import { expect, test } from '@playwright/test';
import { as, futureWeekday, MARK } from './helpers';

test('employee checks in, applies for leave, the Team Leader approves it, the employee cancels it', async ({ browser }) => {
  const emp = await as(browser, 'employee');

  // Attendance: check in from the dashboard (skipped if already done today, or a day off).
  const checkIn = emp.getByRole('button', { name: 'Check in' });
  if (await checkIn.isVisible()) {
    await checkIn.click();
    await expect(emp.getByRole('button', { name: 'Check out' })).toBeVisible();
  }

  // Leave: apply for one day of casual leave.
  const day = futureWeekday();
  const reason = `${MARK} family function ${Date.now()}`;
  await emp.getByRole('link', { name: 'Leave', exact: true }).click();
  await emp.getByLabel('Leave type').selectOption({ label: 'Casual Leave' });
  await emp.getByLabel('From').fill(day);
  await emp.getByLabel('To').fill(day);
  await emp.getByLabel('Reason').fill(reason);
  await emp.getByRole('button', { name: 'Submit' }).click();
  await expect(emp.getByText(/Sent to Tanvi Lead for approval \(1 day\)/)).toBeVisible();

  // The Team Leader approves it.
  const tl = await as(browser, 'tl');
  await tl.goto('/leave?tab=approvals');
  const row = tl.getByRole('row', { name: new RegExp(reason.replace(/[[\]]/g, '\\$&')) });
  await row.getByRole('button', { name: 'Approve' }).click();
  await expect(row.getByRole('button', { name: 'Approve' })).toHaveCount(0);

  // The employee sees it approved, then cancels it (it has not started yet).
  await emp.reload();
  const shown = await emp.evaluate((d) => new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }), day);
  const mine = emp.getByRole('listitem').filter({ hasText: shown }).filter({ hasText: 'Casual Leave' });
  await expect(mine.getByText('Approved')).toBeVisible();
  await mine.getByRole('button', { name: 'Cancel' }).click();
  await expect(mine.getByText('Cancelled')).toBeVisible();
});
