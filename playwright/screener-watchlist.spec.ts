import { test } from '@playwright/test';
import credentials from '../SimpleScreening/credentials';

test('Get the CMP and PE for watchlist companies', async ({ page }) => {
  await page.goto('https://www.screener.in/');
  await page.getByRole('link', { name: ' Login' }).click();
  await page.getByRole('textbox', { name: 'Email' }).click();
  await page.getByRole('textbox', { name: 'Email' }).fill(credentials.username);
  await page.getByRole('textbox', { name: 'Password' }).click();
  await page.getByRole('textbox', { name: 'Password' }).fill(credentials.password);
  await page.getByRole('button', { name: ' Login' }).click();
  await page.getByRole('link', { name: ' Watchlist View' }).click();

  const companyIds = [
    // UNIECOM
    '1284886',
    // EXIDEIND
    '982',
    // MEDIASSIST
    '1284633',
    // JMFINANCIL
    '1637',
    // GRWRHITECH
    '1102',
    // PRLIND
    '1284780',
    // SSEGL
    '1284872',
    // NUVAMA
    '1284522',
    // AVPINFRA
    '1284717',
    // ALLETEC
    '1275372'
  ];

  for (const id of companyIds) {
    const row = page.locator(`tr[data-row-company-id="${id}"]`);
    const tdElements = row.locator('td');
    const current_price = await tdElements.nth(3).textContent();
    const pe_ratio = await tdElements.nth(4).textContent();

    // Make API call to local server as a PUT call with enedpoint /update-stock-screener. Data is sent as JSON body.
    const response = await page.request.put('http://localhost:3001/update-stock-screener', {
      data: {
        screener_id: id,
        current_price: current_price ? parseFloat(current_price.replace(/,/g, '')) : null,
        pe_ratio: pe_ratio ? parseFloat(pe_ratio.replace(/,/g, '')) : null
      }
    });
  }
});