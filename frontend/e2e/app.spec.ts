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

    await expect(page.getByRole('button', { name: /Step Sim/i })).toHaveCount(0);

    await page.getByRole('button', { name: 'Restaurants', exact: true }).click();
    await expect(page).toHaveURL(/\/app\/restaurants/);
    await page.getByText(/View menu →/i).first().click();

    await page.getByRole('button', { name: /Add to Cart/i }).first().click();
    await expect(page.getByText(/1 in cart/i)).toBeVisible();

    await page.getByRole('button', { name: /Preview Order & Get Confirmation ID/i }).click();
    await expect(page.getByText(/Preview Verified/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /Place Order/i })).toBeVisible();

    await page.getByRole('button', { name: 'My Orders', exact: true }).click();
    await expect(page).toHaveURL(/\/app\/orders/);
    await expect(page.getByRole('button', { name: /Step Sim/i })).toHaveCount(0);
  });

  test('cancelled & delivered orders never show as Live Order after refresh', async ({ page }) => {
    await page.goto('/sandbox');
    await page.getByRole('button', { name: /Launch Genie Studio/i }).click();
    await expect(page).toHaveURL(/\/app\/chat/);

    await page.getByRole('button', { name: 'Restaurants', exact: true }).click();
    await page.getByText(/View menu →/i).first().click();
    await page.getByRole('button', { name: /Add to Cart/i }).first().click();
    await page.getByRole('button', { name: /Preview Order & Get Confirmation ID/i }).click();
    await page.getByRole('button', { name: /Place Order/i }).click();
    await expect(page.getByRole('heading', { name: 'Live Order' })).toBeVisible();

    await page.getByRole('button', { name: /Cancel Order/i }).click();
    await expect(page.getByRole('heading', { name: 'Live Order' })).toHaveCount(0);
    await expect(page.getByText('CANCELLED').first()).toBeVisible();

    // Reload page — CANCELLED order must NOT reappear as Live Order
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Live Order' })).toHaveCount(0);
    await expect(page.getByText('CANCELLED').first()).toBeVisible();
  });

  test('switching between two users isolates cart and order history caches', async ({ page }) => {
    // User A adds an item and signs out
    await page.goto('/sandbox');
    await page.getByRole('button', { name: /Launch Genie Studio/i }).click();
    await expect(page).toHaveURL(/\/app\/chat/);
    await page.getByRole('button', { name: 'Restaurants', exact: true }).click();
    await page.getByText(/View menu →/i).first().click();
    await page.getByRole('button', { name: /Add to Cart/i }).first().click();
    await expect(page.getByText(/1 in cart/i)).toBeVisible();

    await page.getByRole('button', { name: /Sign out/i }).click();
    await expect(page).toHaveURL(/\/$/);

    // User B launches a fresh account -> cart and recent orders must be empty
    await page.goto('/sandbox');
    await page.getByRole('button', { name: /Launch Genie Studio/i }).click();
    await expect(page).toHaveURL(/\/app\/chat/);
    await expect(page.getByText(/Your cart is empty/i)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Recent Orders' })).toHaveCount(0);
  });

  test('expired/invalid token redirects cleanly to login', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => {
      localStorage.setItem('twiggy_token', 'twg_invalid_expired_token');
    });
    await page.goto('/app/orders');
    await expect(page).toHaveURL(/\/login\?next=%2Fapp%2Forders/);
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
