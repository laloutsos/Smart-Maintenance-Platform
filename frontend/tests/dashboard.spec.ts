import { expect, test } from "@playwright/test";
import type { APIRequestContext } from "@playwright/test";

const apiUrl = "http://127.0.0.1:8010";

async function createAsset(request: APIRequestContext, name: string) {
  const response = await request.post(`${apiUrl}/api/v1/assets/`, {
    data: { name, asset_type: "Pump", location: "Workshop" },
  });
  expect(response.status()).toBe(201);
  const asset: { id: number } = await response.json();
  return asset.id;
}

async function postReading(request: APIRequestContext, assetId: number, temperature: number, timestamp: string) {
  const response = await request.post(`${apiUrl}/api/v1/assets/${assetId}/measurements/`, {
    data: { temperature_c: temperature, vibration_mm_s: 2, power_kw: 4, measured_at: timestamp },
  });
  expect(response.status()).toBe(201);
}

test.beforeEach(async ({ request }) => {
  const response = await request.post(`${apiUrl}/__tests__/reset`);
  expect(response.status()).toBe(204);
});

test("navigation opens one page at a time and supports browser history", async ({ page }) => {
  await page.goto("/#work-orders");
  await expect(page.getByRole("heading", { name: "Work Orders" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Work Orders", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "Asset Monitoring" })).toHaveCount(0);

  await page.getByRole("link", { name: "Alerts", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Reported alerts" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Maintenance tasks" })).toHaveCount(0);

  await page.goBack();
  await expect(page.getByRole("heading", { name: "Maintenance tasks" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Work Orders" })).toBeVisible();
});

test("register, search, edit and delete equipment on a narrow screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#assets");
  await expect(page.getByText("No assets found.")).toBeVisible();

  await page.getByRole("button", { name: "Add asset", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name", { exact: true }).fill("Water pump");
  await dialog.getByLabel("Equipment type").fill("Pump");
  await dialog.getByLabel("Location").fill("Workshop North");
  await dialog.getByRole("button", { name: "Add asset" }).click();
  await expect(page.getByText("Water pump added.")).toBeVisible();

  await page.getByRole("searchbox").fill("Workshop North");
  await expect(page.getByRole("status").filter({ hasText: "1 result" })).toBeVisible();
  await page.getByRole("button", { name: "Water pump", exact: true }).click();
  await dialog.getByRole("button", { name: "Edit asset" }).click();
  await expect(dialog.getByLabel("Name", { exact: true })).toHaveValue("Water pump");
  await dialog.getByLabel("Name", { exact: true }).fill("Cooling pump");
  await dialog.getByLabel("Location").fill("Workshop South");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(dialog.getByRole("heading", { name: "Cooling pump" })).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(page.getByText("No assets match your search.")).toBeVisible();

  await page.getByRole("searchbox").fill("");
  await page.getByRole("button", { name: "Cooling pump", exact: true }).click();
  await dialog.getByRole("button", { name: "Edit asset" }).click();
  await dialog.getByRole("button", { name: "Delete asset", exact: true }).click();
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Save changes" })).toBeVisible();
  await dialog.getByRole("button", { name: "Delete asset", exact: true }).click();
  await dialog.getByRole("button", { name: "Delete asset", exact: true }).click();
  await expect(page.getByText("Cooling pump deleted.")).toBeVisible();
  await expect(page.getByText("No assets found.")).toBeVisible();
});

test("an incoming alert can lead to completed maintenance and protected history", async ({ page, request }) => {
  const assetId = await createAsset(request, "Service pump");
  const reading = await request.post(`${apiUrl}/__tests__/telemetry/${assetId}`, {
    data: { temperature_c: 85, vibration_mm_s: 2, power_kw: 4 },
  });
  expect(reading.status()).toBe(204);

  const summaryCount = (label: string) => page.locator(".stat-card").filter({ hasText: label }).locator(".stat-value");
  await page.goto("/#overview");
  await expect(summaryCount("Total Assets")).toHaveText("1");
  await expect(summaryCount("Operational Assets")).toHaveText("1");
  await expect(summaryCount("Active Alerts")).toHaveText("1");
  await expect(summaryCount("Open Work Orders")).toHaveText("0");

  await page.getByRole("link", { name: "Alerts", exact: true }).click();
  await page.getByLabel("Filter by alert status").selectOption("open");
  await page.getByRole("button", { name: /Open alert.*Service pump/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox", { name: "Alert status", exact: true }).selectOption("in_progress");
  await dialog.getByRole("button", { name: "Save alert status" }).click();
  await expect(dialog.getByText("Alert status saved.")).toBeVisible();

  await dialog.getByLabel("Title").fill("Inspect pump belt");
  await dialog.getByLabel("Description").fill("Check the drive belt and cooling system.");
  await dialog.getByRole("button", { name: "Create work order" }).click();
  await expect(dialog.getByRole("heading", { name: /Inspect pump belt/ })).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(page.getByText("No alerts match this status.")).toBeVisible();

  await page.getByRole("link", { name: "Overview", exact: true }).click();
  await expect(summaryCount("Active Alerts")).toHaveText("1");
  await expect(summaryCount("Open Work Orders")).toHaveText("1");

  await page.getByRole("link", { name: "Work Orders", exact: true }).click();
  await page.getByRole("button", { name: "Inspect pump belt" }).click();
  await dialog.getByRole("combobox", { name: "Status", exact: true }).selectOption("completed");
  await dialog.getByRole("combobox", { name: "Maintenance outcome (optional)", exact: true }).selectOption("confirmed_failure");
  await dialog.getByLabel("Failure date and time (local, optional)").fill("2024-06-11T09:30");
  await dialog.getByLabel("Diagnosis (optional)").fill("Loose belt");
  await dialog.getByLabel("Work performed (optional)").fill("Adjusted belt tension");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(dialog.getByText("Work order saved.")).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(page.getByText("completed", { exact: true })).toBeVisible();

  await page.getByRole("link", { name: "Overview", exact: true }).click();
  await expect(summaryCount("Open Work Orders")).toHaveText("0");

  await page.getByRole("link", { name: "Assets", exact: true }).click();
  await page.getByRole("button", { name: "Service pump", exact: true }).click();
  await dialog.getByRole("tab", { name: "History" }).click();
  const history = dialog.getByRole("tabpanel", { name: "History" });
  await history.getByText(/WO-\d+ Inspect pump belt/).click();
  await expect(history.getByText("Confirmed failure", { exact: true })).toBeVisible();
  await expect(history.getByText("Adjusted belt tension", { exact: true })).toBeVisible();
  await expect(history.getByText("85 \u00b0C")).toBeVisible();

  await dialog.getByRole("button", { name: "Edit asset" }).click();
  await dialog.getByRole("button", { name: "Delete asset", exact: true }).click();
  await dialog.getByRole("button", { name: "Delete asset", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("existing sensor measurements");
});

test("analytics switches equipment and refreshes the latest reading", async ({ page, request }) => {
  const first = await createAsset(request, "First pump");
  const second = await createAsset(request, "Second pump");
  await postReading(request, first, 65, "2024-05-01T10:00:00Z");
  await postReading(request, first, 72, "2024-05-01T11:00:00Z");

  await page.goto("/#analytics");
  await expect(page.getByText("72 \u00b0C", { exact: true })).toBeVisible();
  await expect(page.getByText("Most recent 2 readings")).toBeVisible();

  await page.getByRole("combobox", { name: "Equipment", exact: true }).selectOption(String(second));
  await expect(page.getByText("No readings recorded for this asset.")).toBeVisible();
  await postReading(request, second, 55, "2024-05-01T13:00:00Z");
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(page.getByText("55 \u00b0C", { exact: true })).toBeVisible();
  await expect(page.getByText("Most recent reading", { exact: true })).toBeVisible();
});
