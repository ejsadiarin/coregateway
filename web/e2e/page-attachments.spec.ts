import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import type { Page } from "@playwright/test";
import { API_URL as api, expect, login, test } from "./fixtures";

// A file pasted or dropped into a page (coregateway#166) is attached to it
// and linked on that line as attachments/<name>; the vault worker writes it
// to .e2e/vault/attachments (as ~/vault/core/attachments on the homelab)
// and leaves the link in place. The vault is one per server: these run one
// at a time and let it go at the end.

const vault = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../.e2e/vault");

test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ page }) => {
  await login(page);
  expect((await page.request.put(`${api}/api/coreban/vault`, { data: { mirror: true } })).ok()).toBe(true);
});

test.afterEach(async ({ page }) => {
  await page.request.put(`${api}/api/coreban/vault`, { data: { mirror: false } });
});

async function newPage(page: Page, text: string): Promise<string> {
  const posted = await page.request.post(`${api}/api/coreban/notes`, { data: { text } });
  expect(posted.ok(), await posted.text()).toBe(true);
  const id = ((await posted.json()) as { id: string }).id;
  expect((await page.request.patch(`${api}/api/coreban/notes/${id}`, { data: { page: true } })).ok()).toBe(true);
  return id;
}

const pageText = async (page: Page, id: string) =>
  ((await (await page.request.get(`${api}/api/coreban/notes/${id}`)).json()) as { text: string }).text;

// files go into the editor as a browser hands them over: pasted from the
// clipboard at the cursor, or dropped on the line under the point.
async function hand(
  page: Page,
  how: "paste" | "drop",
  // base64 is a file's bytes; without them, a 40x30 PNG drawn in the
  // browser, as a screenshot pasted from the clipboard would be.
  files: { name: string; type: string; base64?: string }[],
  at?: string,
) {
  await page.locator(".cm-content").evaluate(
    async (el, { how, files, at }) => {
      const dt = new DataTransfer();
      for (const f of files) {
        let blob: Blob;
        if (f.base64) blob = new Blob([Uint8Array.from(atob(f.base64), (c) => c.charCodeAt(0))]);
        else {
          const c = new OffscreenCanvas(40, 30);
          const g = c.getContext("2d")!;
          g.fillStyle = "#e0663a";
          g.fillRect(0, 0, 40, 30);
          blob = await c.convertToBlob({ type: "image/png" });
        }
        dt.items.add(new File([blob], f.name, { type: f.type }));
      }
      if (how === "paste") {
        el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
        return;
      }
      const line = [...el.querySelectorAll(".cm-line")].find((l) => l.textContent === at)!;
      const box = line.getBoundingClientRect();
      const init = { dataTransfer: dt, bubbles: true, cancelable: true, clientX: box.left + 5, clientY: box.top + box.height / 2 };
      el.dispatchEvent(new DragEvent("dragover", init));
      el.dispatchEvent(new DragEvent("drop", init));
    },
    { how, files, at },
  );
}

test("an image pasted into a page lands on its line, in the vault and the bucket", async ({ page }) => {
  const title = `Paste test ${Date.now().toString(36)}`;
  const id = await newPage(page, `${title}\nFirst line\nSecond line`);
  await page.goto(`/dashboard/feed/pages/${id}`);
  const editor = page.getByRole("textbox", { name: "Page text" });
  await expect(editor).toContainText("Second line");

  // The cursor at the end of the first line; the image goes below it.
  await editor.getByText("First line", { exact: true }).click();
  await page.keyboard.press("End");
  await hand(page, "paste", [{ name: "Screenshot.png", type: "image/png" }]);

  const escaped = encodeURIComponent(title);
  const link = new RegExp(`^${title}\\nFirst line\\n!\\[\\]\\(attachments/${escaped}%20\\d{8}-\\d{6}\\.webp\\)\\nSecond line$`);
  await expect.poll(() => pageText(page, id), { timeout: 20_000 }).toMatch(link);
  const text = await pageText(page, id);
  const name = decodeURIComponent(/attachments\/([^)]+)\)/.exec(text)![1]);

  // Shown in the editor as the picture itself, and not again in the grid.
  await expect(page.locator(".cm-embed img")).toHaveAttribute("alt", name);
  await expect(page.getByRole("list", { name: "Attachments" })).toHaveCount(0);

  // In the vault: the file under its name, the page linking it in place.
  await expect
    .poll(async () => (await readdir(path.join(vault, "attachments")).catch(() => [] as string[])).includes(name), {
      timeout: 20_000,
    })
    .toBe(true);
  const md = await readFile(path.join(vault, `${title}.md`), "utf8");
  expect(md).toContain(`\nFirst line\n![](attachments/${escaped}`);
  expect(md).not.toContain("core:attachments");

  // In the bucket, as WebP.
  const note = (await (await page.request.get(`${api}/api/coreban/notes/${id}`)).json()) as {
    attachments: { filename: string; content_type: string; url: string }[];
  };
  expect(note.attachments.map((a) => [a.filename, a.content_type])).toEqual([[name, "image/webp"]]);
  const stored = await page.request.get(note.attachments[0].url);
  expect(stored.ok()).toBe(true);
  expect((await stored.body()).subarray(8, 12).toString()).toBe("WEBP");
});

test("documents dropped on a line keep their names, numbered on a clash", async ({ page }) => {
  const title = `Drop test ${Date.now().toString(36)}`;
  const pdf = `invoice-${Date.now().toString(36)}.pdf`;
  const id = await newPage(page, `${title}\nBills\nEnd`);
  await page.goto(`/dashboard/feed/pages/${id}`);
  const editor = page.getByRole("textbox", { name: "Page text" });
  await expect(editor).toContainText("End");

  const doc = { name: pdf, type: "application/pdf", base64: Buffer.from("%PDF-1.4\n%%EOF\n").toString("base64") };
  await hand(page, "drop", [doc, doc], "Bills");

  const second = pdf.replace(".pdf", " 2.pdf");
  await expect
    .poll(() => pageText(page, id), { timeout: 20_000 })
    .toBe(
      `${title}\nBills\n[${pdf}](attachments/${encodeURIComponent(pdf)})\n[${second}](attachments/${encodeURIComponent(second)})\nEnd`,
    );
  await expect
    .poll(async () => {
      const files = await readdir(path.join(vault, "attachments")).catch(() => [] as string[]);
      return files.includes(pdf) && files.includes(second);
    }, { timeout: 20_000 })
    .toBe(true);
});
