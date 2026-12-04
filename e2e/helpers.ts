import { expect, type Browser, type Page } from '@playwright/test';

export const PASS = 'Demo@1234';
export const USERS = {
  director: 'director@buildint.local',
  hr: 'hr@buildint.local',
  hod: 'hod@buildint.local',
  tl: 'tl@buildint.local',
  employee: 'employee@buildint.local',
} as const;

/** Every record these tests create is marked with this, so teardown can remove it. */
export const MARK = '[ui-test]';

export async function signIn(page: Page, email: string, password = PASS) {
  await page.goto('/');
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

/** A fresh browser session for one person, signed in and on the dashboard. */
export async function as(browser: Browser, who: keyof typeof USERS) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  await signIn(page, USERS[who]);
  await expect(page.getByText(/Welcome/)).toBeVisible();
  return page;
}

/** A working weekday well in the future, different on each run, away from the seeded holidays. */
export function futureWeekday(): string {
  const d = new Date();
  d.setDate(d.getDate() + 60 + Math.floor(Math.random() * 200));
  while (d.getDay() === 0 || d.getDay() === 6 || (d.getMonth() === 11 && d.getDate() > 20) || d.getDate() === 26 || d.getDate() === 15 || d.getDate() === 2) {
    d.setDate(d.getDate() + 1);
  }
  return d.toLocaleDateString('en-CA');
}

export const today = () => new Date().toLocaleDateString('en-CA');
