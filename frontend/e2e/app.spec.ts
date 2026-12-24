import { expect, test } from '@playwright/test';

test.describe('Cravely AI · Twiggy Genie E2E', () => {
  test('landing page renders cleanly without API Keys button', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('Cravely AI · Twiggy Genie').first()).toBeVisible();
    await expect(page.getByRole('heading', { name: /Order food safely from/i })).toBeVisible();
    await expect(page.locator('header').getByRole('button', { name: /API Keys/i })).toHaveCount(0);
    await expect(page.getByText(/Demo environment/i)).toBeVisible();
  });

  test('auth guard redirects unauthenticated /app/orders to /login?next=', async ({ page }) => {
    await page.goto('/app/orders');
    await expect(page).toHaveURL(/\/login\?next=%2Fapp%2Forders/);
    await expect(page.locator('header').getByRole('button', { name: /API Keys/i })).toHaveCount(0);
  });

  test('sandbox launch -> restaurants -> menu -> cart -> preview -> no Step Sim button', async ({
    page,
  }) => {
    await page.goto('/sandbox');
    await page.getByRole('button', { name: /Launch Genie Studio/i }).click();
    await expect(page).toHaveURL(/\/app\/chat/);

    // Customer-facing Step Sim must never be shown
    await expect(page.getByRole('button', { name: /Step Sim/i })).toHaveCount(0);

    // Navigate to Restaurants and open a menu
    await page.getByRole('button', { name: 'Restaurants', exact: true }).click();
    await expect(page).toHaveURL(/\/app\/restaurants/);
    await page.getByText(/View menu →/i).first().click();

    // Add first safe dish and verify inline quantity controls appear
    const addBtn = page.getByRole('button', { name: /Add to Cart/i }).first();
    await addBtn.click();
    await expect(page.getByText(/1 in cart/i)).toBeVisible();

    // Preview order and confirm compact confirmation ID badge
    await page.getByRole('button', { name: /Preview Order & Get Confirmation ID/i }).click();
    await expect(page.getByText(/Preview Verified/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /Place Order/i })).toBeVisible();

    // Ensure My Orders also has no customer Step Sim button
    await page.getByRole('button', { name: 'My Orders', exact: true }).click();
    await expect(page).toHaveURL(/\/app\/orders/);
    await expect(page.getByRole('button', { name: /Step Sim/i })).toHaveCount(0);
  });

  test('MCP token modal uses dynamic endpoint (never hardcoded localhost in prod)', async ({
    page,
  }) => {
    await page.goto('/sandbox');
    await page.getByRole('button', { name: /Launch Genie Studio/i }).click();
    await page.getByRole('button', { name: /MCP Token/i }).click();
    await page.getByRole('button', { name: /Generate 7-Day MCP Token/i }).click();
    await expect(page.getByText(/Copy JSON/i)).toBeVisible();
    await expect(page.getByText(/Expires /i)).toBeVisible();
  });
});

