import { expect, test } from '@playwright/test';
import { as } from './helpers';

test('Director sees the company MIS dashboard, exports it and has the report schedules', async ({ browser }) => {
  const d = await as(browser, 'director');
  await d.getByRole('link', { name: 'Reports & MIS' }).click();
  await expect(d.getByText('Company ·')).toBeVisible();
  for (const s of ['Workforce', 'Attendance', 'Leave', 'Tasks', 'Projects', 'KPI', 'Performance reviews', 'Achievements']) {
    await expect(d.getByRole('heading', { name: s, exact: true })).toBeVisible();
  }
  const [file] = await Promise.all([d.waitForEvent('download'), d.getByRole('button', { name: 'Export Excel' }).click()]);
  expect(file.suggestedFilename()).toMatch(/\.xlsx$/);

  await d.getByRole('tab', { name: 'Report schedules' }).click();
  await expect(d.getByText('Daily Director report')).toBeVisible();
  await expect(d.getByText('Weekly Director report')).toBeVisible();
  await expect(d.getByText('Monthly MIS pack')).toBeVisible();
});

test('a Team Leader sees only their team, and an employee has no MIS access', async ({ browser }) => {
  const tl = await as(browser, 'tl');
  await tl.goto('/reports');
  await expect(tl.getByText('Your team ·')).toBeVisible();
  await expect(tl.getByRole('button', { name: 'Export Excel' })).toHaveCount(0);

  const emp = await as(browser, 'employee');
  await expect(emp.getByRole('link', { name: 'Reports & MIS' })).toHaveCount(0);
  await emp.goto('/reports');
  await expect(emp.getByText('You do not have access to this page.')).toBeVisible();
});
