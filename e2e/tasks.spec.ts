import { expect, test } from '@playwright/test';
import { as, MARK, today } from './helpers';

test('Team Leader assigns a task, the employee posts a daily update, the Team Leader accepts it', async ({ browser }) => {
  const title = `${MARK} Survey floor 3 sensors ${Date.now()}`;
  const tl = await as(browser, 'tl');
  await tl.getByRole('link', { name: 'Tasks', exact: true }).click();
  await tl.getByRole('button', { name: 'New task' }).click();
  await tl.getByLabel('Title').fill(title);
  await tl.getByLabel('Owner').selectOption({ label: 'Esha Engineer · BI-0005' });
  await tl.getByLabel('Priority').selectOption('HIGH');
  await tl.getByLabel('Due date').fill(today());
  await tl.getByRole('button', { name: 'Create task' }).click();
  await expect(tl.getByRole('heading', { name: title })).toBeVisible();

  const emp = await as(browser, 'employee');
  await emp.goto('/tasks');
  await emp.getByRole('link', { name: title }).click();
  const work = `Walked floor 3 and listed 14 sensor points (${Date.now()})`;
  await emp.getByLabel('Work done today').fill(work);
  await emp.getByLabel('Status').last().selectOption('IN_PROGRESS');
  await emp.getByLabel('Progress %').fill('40');
  await emp.getByLabel('Hours spent').fill('3');
  await emp.getByRole('button', { name: 'Post update' }).click();
  await expect(emp.getByText('Update saved.')).toBeVisible();

  await tl.goto('/tasks?tab=review');
  const card = tl.getByRole('listitem').filter({ hasText: work });
  await card.getByRole('button', { name: 'Accept' }).click();
  // Accepted updates leave the to-review list.
  await expect(card.getByRole('button', { name: 'Accept' })).toHaveCount(0);
  await emp.reload();
  await expect(emp.getByText('Accepted', { exact: true })).toBeVisible();
});
