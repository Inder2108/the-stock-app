const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const { default: axios } = require('axios');
let DATA_FILE = path.resolve(__dirname, '..', 'data.json');

function calculateEMA(values, span) {
  if (!Array.isArray(values) || values.length === 0) return null;
  const k = 2 / (span + 1);
  const ema = [];
  for (let i = 0; i < values.length; i++) {
    const v = Number(values[i]);
    if (isNaN(v)) {
      ema.push(NaN);
      continue;
    }
    if (i === 0) ema.push(v);
    else ema.push(v * k + ema[i - 1] * (1 - k));
  }
  return ema[ema.length - 1];
}

function loadData() {
  try {
    if (!fs.existsSync(DATA_FILE)) return [];
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    return JSON.parse(raw || '[]');
  } catch (err) {
    console.error('Error reading data file', err);
    return [];
  }
}

function saveData(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

// Helper function to calculate total quantity from qty array
function getTotalQty(qtyArray) {
  if (!Array.isArray(qtyArray)) return qtyArray;
  return qtyArray.reduce((sum, q) => sum + q, 0);
}

// Helper function to calculate weighted average price
function getWeightedAvgPrice(qtyArray, avgPriceArray) {
  if (!Array.isArray(qtyArray) || !Array.isArray(avgPriceArray)) return avgPriceArray;
  if (qtyArray.length === 0) return 0;

  let totalValue = 0;
  let totalQty = 0;

  for (let i = 0; i < qtyArray.length; i++) {
    totalValue += (qtyArray[i] * avgPriceArray[i]);
    totalQty += qtyArray[i];
  }

  return totalQty === 0 ? 0 : totalValue / totalQty;
}

async function main() {
  const yahooFinanceLib = await import('yahoo-finance2');
  const yf = yahooFinanceLib.default || yahooFinanceLib;

  const app = express();
  app.use(express.json());
  app.use(cors({
    origin: 'http://localhost:3000'
  }));

  app.get('/stock/:ticker', async (req, res) => {
    const ticker = req.params.ticker;
    try {
      const hist = await yf.historical(ticker, { period: '2y', interval: '1wk' });
      if (!hist || hist.length === 0) return res.status(404).json({ error: 'No data found for ticker' });

      const closePrices = hist.map(h => h.close).filter(v => v != null);
      const ema10 = calculateEMA(closePrices, 10);
      const ema20 = calculateEMA(closePrices, 20);
      const ema40 = calculateEMA(closePrices, 40);

      const quote = await yf.quote(ticker).catch(() => null);
      const currentPrice = (quote && (quote.regularMarketPrice || quote.regularMarketOpen)) || closePrices[closePrices.length - 1];
      const pe = quote && (quote.trailingPE || null) || null;

      return res.json({
        ticker: ticker.toUpperCase(),
        price: currentPrice,
        pe: pe,
        ema_10w: ema10 != null && !Number.isNaN(ema10) ? Number(ema10.toFixed(2)) : null,
        ema_20w: ema20 != null && !Number.isNaN(ema20) ? Number(ema20.toFixed(2)) : null,
        ema_40w: ema40 != null && !Number.isNaN(ema40) ? Number(ema40.toFixed(2)) : null
      });
    } catch (err) {
      console.error(err);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });

  app.post('/add-stock', async (req, res) => {
    const { ticker, qty, avg_price } = req.body;
    if (!ticker || qty == null || avg_price == null) return res.status(400).json({ error: 'ticker, qty and avg_price are required' });
    try {
      const data = loadData();
      let existingStock = null;

      for (const stock of data) {
        if (stock.ticker === ticker.toUpperCase()) {
          // Append to qty and avg_price arrays
          stock.qty.push(qty);
          stock.avg_price.push(avg_price);
          existingStock = stock;
          break;
        }
      }

      // If stock not found, create new entry with arrays
      if (!existingStock) {
        existingStock = {
          ticker: ticker.toUpperCase(),
          qty: [qty],
          avg_price: [avg_price],
          pe_ratio: null,
          current_price: null,
          ema_10w: null,
          ema_20w: null,
          ema_40w: null
        };
        data.push(existingStock);
      }

      saveData(data);
      return res.status(201).json({ message: 'Stock added', item: existingStock });
    } catch (err) {
      console.error(err);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });

  app.get('/stocks', async (req, res) => {
    const data = loadData();
    // Enriched data with calculated totals from arrays
    const enrichedData = data.map(stock => ({
      ...stock,
      qty_total: getTotalQty(stock.qty),
      avg_price_total: getWeightedAvgPrice(stock.qty, stock.avg_price)
    }));
    return res.json(enrichedData);
  });

  app.get('/refresh-stocks', async (req, res) => {
    const data = loadData();
    for (const stock of data) {
      console.log("Fetching price for:", stock.ticker);
      const stockData = await fetch(`https://www.nseindia.com/api/quote-equity?symbol=${stock.ticker}`, {
        headers: {
          'accept': '*/*',
          'accept-language': 'en-GB,en-US;q=0.9,en;q=0.8',
          'priority': 'u=1, i',
          'referer': `https://www.nseindia.com/get-quotes/equity?symbol=${stock.ticker}`,
          'sec-ch-ua': '"Google Chrome";v="141", "Not?A_Brand";v="8", "Chromium";v="141"',
          'sec-ch-ua-mobile': '?0',
          'sec-ch-ua-platform': '"macOS"',
          'sec-fetch-dest': 'empty',
          'sec-fetch-mode': 'cors',
          'sec-fetch-site': 'same-origin',
          'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
          'cookie': '_ga=GA1.1.1012820102.1761303025; nsit=hkqH3CGKNXw4ZaT2V1LYdlsq; AKA_A2=A; _abck=361AD18063FC34B053ED1C1D38CBC2AF~0~YAAQX/EBF4/ygqGaAQAAiN8MxQ4oo5ozXA0rgXTh2v3li6AGbMNeBBsf0dOFYbK5c7F9nclGdpIGPC/KzW4/x9GSc031cPvtCgXX8/tyh3bB7ydyLLS7QUI7ZjPhiBNZo9fwTfxkTFvWIq96RtMI4tnKiNor/0yoRcqsrW3NN7UkpDC9nxLwFJUjw6VkZzg+zdJTINtI/x5zKBrTyCbEg7USMZWmxg/24kS3Zjb62r2pf6z7qGw/1qfIXUats0jG7898sw9GBRlie+Hc7YpWY8plhZ1hNbxgWqdePb1LOWUQgCQbTRxlfDeKRhFQCHHjIKkEtx0BXvm6UOgekkGFIc5FvMbw7qIJVWzNWDWrBPatIWN8XkN86r3sGGBtmvjc2Jx/hZYGooOYljbikB0Cr8EzJRtjBc/lvoX6+uO/ZjjfWqUWqrINEWgPztWUa0dpAtP8v5dYUsm6wOBv89sNHQHlo6MroDF4IA2GIVh7oBlhMnIyKCUBgWF/CvaEc4hC2/EyaY6vNTFjyHZsB6oOWVeiF6fAYe519zNgt+auUvTZ4x3Oe1D/InxrHDuwbRef4ZoHJJuPO/pAxpAJ4SVJV7xj4jDA+/FqMiq87sTbpPxXQ+mmVp148yC4rGaREzou9T9zvQ==~-1~-1~-1~AAQAAAAE%2f%2f%2f%2f%2f0Kj4JfGQm6JxbWRHt9Rnp5mSdmhdAtHTQpW1D1%2fXid3bKJh6OlODcNzRDn4vCuXisVP1KqoPqewIsQaM4VZcn+KliuUBVxZQ8aJ~-1; nseQuoteSymbols=[{"symbol":"PRLIND","identifier":"","type":"equity"}]; bm_mi=D45DDD5AA6812C7F7259F7A976E620E1~YAAQX/EBF/vzgqGaAQAARfUMxR1UcmQcWFcdgATgMCzgmeznsnmuzQyGF5V6hpI0mRpwAfFxH1yOaNTGql5AIbn3GThH8fkEv5TIKrHyNkP8fiCe8/CgKxvnBYSAxWT591Z6+jeZE0efdWaZnNoLiClUYZO/lSah4GGY3hi9d9067DJVHkJISY+QIsbLh+VRbhOEXAFX8QpscTBhEUpXlvfiNP3FdL1fnSiMTeJRvRYq7y4L6089Tufkfosbh/JO3TKzhyUICP5/Qyf1LULBkwseYOI0TGbeyprBgfTe4MNSiTD2EtR7GFXCPkwSE9hxggeYyW9HA5FfS8vGauK3/w==~1; bm_sv=BE2D96621B2B69BA28234A57248E2D31~YAAQX/EBF/zzgqGaAQAARfUMxR3l1oQNZQGgDn8YVLqgZAdeC53a3ZCR/WHav/XwE3BLN8jmGvPHq1U+lFdmso7xPxEVL8LWTvZJJNFOvrYJwb51oQD3SR/llMNZzTwil3KGnNXP5K5Cxvj1uA6wdgILS70sh1oNROPes3eqYRAEO4N2w38jpwLZSgsySSm3bMlTPlSCKFhJvu1i0QWa+T0k5X540V/m8PDSj0rheiEyVXHxs/edzRhNea2TySUTSBE=~1; bm_sz=376D9559A683DE40F67F331B3753B3C4~YAAQX/EBF/3zgqGaAQAARfUMxR1Kt9AedwUrtrhN0BH2BQstYbAvgQdRlyOC/QxbwXL3kgiLyfc+ARbRNJeuTCKFvjEkDoNjIcTu2xK+VQy2Q/Y+xFeyXXFy/+pJOe8mXYdvT3FFyfXocYhLMAuPe4zVCtCa15DomH4dOnaeFtx5MwTyYk4fhJUOuAI6zUOVOvxtynFMQs3yu9j8G/pRI+sSklkR7bart0lSOALNw/40A/uHK32KkdvQ6ucyNmsQdMGEf+78uhIdCktQFHh7dVUU9rGs4OnpDauuORgvv57m4NnehTy1iRzf2O5IdbRHqP62oy0CnKDsd0tp/oSXx3kZrAGW1bjEWtRhFhhwGfzEFysHB+ELkUN5ILv68ODRGp86iuSlISZi4TN4oDArCIVMaQ==~3486256~4274481; _ga_87M7PJ3R97=GS2.1.s1764242546$o20$g1$t1764242552$j54$l0$h0; ak_bmsc=9CD40AE6B6AAF0189F92EB296D690C60~000000000000000000000000000000~YAAQX/EBFwH0gqGaAQAAqvUMxR35a+FWYa2RP81nDEAvhvKQj/u/V0robWK7uGhdZHAT9o0//NdgYcHT5exbDTkjaXGuAwbvOpG50/JTTUNFOpQPLVlvEc+OQigeV+GECls0WhcyCoIH6VkGQqqYTZvQ+XWzMyObBeYFaNX9qBBu7nLIRZQ3XaO1xAt3+F/E7JmMjitolKdhNwIK0uScjNMX+JSDeoQrpgYdQJaD6sYJ+Bxn5nu+xsNnHADKN1QjZvCgIKwPKbfw+wBV9iiBENSnsfGy+ZE+xm6KfAhz+zzJxIyNXWjbWbPm5ClvLLzUS1ZCfmPEABinyJNdEH76bxmK0sBHCsDvPJbYdESVYoAfug6HUMMnMgjLh9w7+IJH1hXpK3iTx4GeHpR7pWUIneTpYlOJgBplLZIetIMpHMuZe6yAOYxRkuaoG58TH0V6RG9JgHk8FiqKLPHuHG++M5WqB6oDP9R8Kodl9CnxN4rT0Ktd3BJZTes='
        }
      }).then(response => {
        console.log("Got price for:", stock.ticker);
        return response.json();
      }).catch(err => {
        console.error(`Error fetching price for ${stock.ticker}:`, err);
        return res.status(500).json({ error: 'Internal server error' });
      });
      stock.current_price = stockData.priceInfo.lastPrice;
      stock.pe_ratio = stockData.metadata.pdSymbolPe;
    }
    saveData(data);
    return res.json(data);
  });

  // Yahoo Finance based implementation
  // app.get('/stocks', async (req, res) => {
  //   const data = loadData();
  //   try {
  //     for (const stock of data) {
  //       console.log("Fetching price for:", stock.ticker);
  //       const hist = await yf.historical(stock.ticker, { period: '2y', interval: '1wk' });
  //       if (!hist || hist.length === 0) {
  //         console.warn(`No historical data found for ${stock.ticker}`);
  //         continue;
  //       }

  //       const closePrices = hist.map(h => h.close).filter(v => v != null);
  //       const ema10 = calculateEMA(closePrices, 10);
  //       const ema20 = calculateEMA(closePrices, 20);
  //       const ema40 = calculateEMA(closePrices, 40);

  //       const quote = await yf.quote(stock.ticker).catch(() => null);
  //       if (!quote) {
  //         console.warn(`No quote data found for ${stock.ticker}`);
  //         continue;
  //       }

  //       stock.current_price = quote.regularMarketPrice || closePrices[closePrices.length - 1];
  //       stock.pe_ratio = quote.trailingPE || null;
  //       stock.ema_10w = ema10 != null && !Number.isNaN(ema10) ? Number(ema10.toFixed(2)) : null;
  //       stock.ema_20w = ema20 != null && !Number.isNaN(ema20) ? Number(ema20.toFixed(2)) : null;
  //       stock.ema_40w = ema40 != null && !Number.isNaN(ema40) ? Number(ema40.toFixed(2)) : null;
  //     }
  //     saveData(data);
  //     return res.json(data);
  //   } catch (err) {
  //     console.error('Error fetching stock data:', err);
  //     return res.status(500).json({ error: 'Internal server error' });
  //   }
  // });

  app.put('/update-stock', (req, res) => {
    const { ticker, qty, avg_price } = req.body;
    if (!ticker || qty == null || avg_price == null) return res.status(400).json({ error: 'ticker, qty and avg_price are required' });
    const data = loadData();
    let updated = false;
    let item = null;
    for (const it of data) {
      if (it.ticker === ticker.toUpperCase()) {
        // Update arrays instead of single values
        it.qty = [qty];
        it.avg_price = [avg_price];
        updated = true;
        item = it;
        break;
      }
    }
    if (!updated) return res.status(404).json({ error: 'Ticker not found' });
    saveData(data);
    return res.json({ message: 'Stock updated', item });
  });

  app.get('/refresh-price', async (req, res) => {
    const data = loadData();
    try {
      for (const item of data) {
        const hist = await yf.historical(item.ticker, { period: '2y', interval: '1wk' });
        if (!hist || hist.length === 0) return res.status(404).json({ error: `No data found for ticker ${item.ticker}` });
        const closePrices = hist.map(h => h.close).filter(v => v != null);
        const ema10 = calculateEMA(closePrices, 10);
        const ema20 = calculateEMA(closePrices, 20);
        const ema40 = calculateEMA(closePrices, 40);

        const quote = await yf.quote(item.ticker).catch(() => null);
        const currentPrice = quote && (quote.regularMarketPrice || closePrices[closePrices.length - 1]);
        const pe = quote && (quote.trailingPE || null);

        item.current_price = currentPrice;
        item.pe_ratio = pe;
        item.ema_10w = ema10 != null && !Number.isNaN(ema10) ? Number(ema10.toFixed(2)) : null;
        item.ema_20w = ema20 != null && !Number.isNaN(ema20) ? Number(ema20.toFixed(2)) : null;
        item.ema_40w = ema40 != null && !Number.isNaN(ema40) ? Number(ema40.toFixed(2)) : null;
      }
      saveData(data);
      return res.json({ message: 'Price refreshed', item: data[data.length - 1] || null });
    } catch (err) {
      console.error(err);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });

  // New PUT endpoint to update each stock in data.json based on screener id
  app.put('/update-stock-screener', (req, res) => {
    const { screener_id, pe_ratio, current_price } = req.body;
    if (!screener_id || pe_ratio == null || current_price == null) return res.status(400).json({ error: 'data required fro PUT call missing' });
    const data = loadData();
    let updated = false;
    let item = null;
    for (const it of data) {
      if (it.screener_id === screener_id) {
        // Update arrays instead of single values
        it.current_price = current_price;
        it.pe_ratio = pe_ratio;
        updated = true;
        item = it;
        break;
      }
    }
    if (!updated) return res.status(404).json({ error: 'Ticker not found' });
    saveData(data);
    return res.json({ message: 'Stock updated from latest data of screener', item });
  });

  const PORT = process.env.PORT || 3001;
  if (!fs.existsSync(DATA_FILE)) saveData([]);
  app.listen(PORT, () => console.log(`Finance server listening on port ${PORT}`));
}

main().catch(err => {
  console.error('Failed to start server', err);
});
