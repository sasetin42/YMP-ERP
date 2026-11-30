/** Printing helpers for the QR badge and daily-pass posters. */

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Opens a dedicated print window for a rendered PNG. Using its own document
 * keeps the dashboard's layout and print styles out of the result.
 * Returns false when the browser blocks the popup.
 */
export function printImageDataUrl(dataUrl: string, title: string): boolean {
  if (typeof window === 'undefined') return false;

  const printWindow = window.open('', '_blank', 'width=900,height=1200');
  if (!printWindow) return false;

  printWindow.onload = () => {
    printWindow.focus();
    printWindow.print();
  };

  printWindow.document.write(`<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
  html, body { margin: 0; padding: 0; background: #ffffff; }
  body { display: flex; align-items: flex-start; justify-content: center; padding: 24px; }
  img { width: 100%; max-width: 520px; height: auto; display: block; }
  @media print {
    body { padding: 0; }
    img { max-width: 100%; }
  }
</style>
</head>
<body><img src="${dataUrl}" alt="${escapeHtml(title)}" /></body>
</html>`);
  printWindow.document.close();

  return true;
}
