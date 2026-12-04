import { expect, test } from '@playwright/test';
import { as, signIn, today } from './helpers';

test('HR adds an employee, who signs in, sets a password and sees their joining checklist', async ({ browser }) => {
  const email = `pilot.${Date.now()}@ui-test.local`;
  const hr = await as(browser, 'hr');
  await hr.goto('/employees/new');
  await hr.getByLabel('First name *').fill('Pilot');
  await hr.getByLabel('Last name *').fill('Joiner');
  await hr.getByLabel('Work email *').fill(email);
  await hr.getByLabel('Date of joining *').fill(today());
  await hr.getByLabel('Reporting manager').selectOption({ label: 'Tanvi Lead (BI-0004)' });
  await hr.getByRole('button', { name: 'Save' }).click();
  const password = (await hr.locator('code').first().innerText()).trim();
  expect(password.length).toBeGreaterThan(7);

  await hr.getByRole('link', { name: 'View profile' }).click();
  await hr.getByRole('main').getByRole('link', { name: 'Onboarding' }).click();
  await expect(hr.getByText(/of \d+ done/)).toBeVisible();

  const ctx = await browser.newContext();
  const joiner = await ctx.newPage();
  await signIn(joiner, email, password);
  const fresh = 'Joiner@2026!';
  // First sign-in asks for a new password.
  await joiner.getByLabel('Current password').fill(password);
  await joiner.getByLabel('New password', { exact: true }).fill(fresh);
  await joiner.getByLabel('Confirm new password').fill(fresh);
  await joiner.getByRole('button', { name: /password/i }).click();
  await expect(joiner.getByText(/Welcome/)).toBeVisible();
  await joiner.goto('/onboarding/me');
  await expect(joiner.getByText(/ID proof/)).toBeVisible();
});
