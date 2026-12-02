export const DEFAULT_MAX_PDF_BYTES = 10 * 1024 * 1024;
export const DEFAULT_MAX_PDF_PAGES = 30;

export interface PdfExtractOptions {
  maxBytes?: number;
  maxPages?: number;
}

export interface PdfExtractResult {
  text: string;
  pageCount: number;
  truncatedPages: boolean;
}

async function readFileAsUint8Array(file: File): Promise<Uint8Array> {
  if (typeof file.arrayBuffer === 'function') {
    const buffer = await file.arrayBuffer();
    return new Uint8Array(buffer);
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(new Uint8Array(reader.result));
      } else {
        reject(new Error('Không thể đọc dữ liệu nhị phân của file PDF.'));
      }
    };
    reader.onerror = () => reject(new Error('Không thể đọc file PDF đã chọn.'));
    reader.readAsArrayBuffer(file);
  });
}

function formatMegabytes(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(1);
}

/**
 * Lazily loads `pdfjs-dist` and extracts text from up to `maxPages` pages of a PDF file.
 * Validates file size before dynamically importing `pdfjs-dist`.
 */
export async function extractTextFromPdf(
  file: File,
  options?: PdfExtractOptions
): Promise<PdfExtractResult> {
  const maxBytes = options?.maxBytes ?? DEFAULT_MAX_PDF_BYTES;
  const maxPages = options?.maxPages ?? DEFAULT_MAX_PDF_PAGES;

  if (file.size <= 0) {
    throw new Error('File PDF rỗng hoặc không hợp lệ.');
  }

  if (file.size > maxBytes) {
    const maxMb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
    throw new Error(
      `File PDF vượt quá giới hạn ${maxMb} MB (dung lượng hiện tại: ${formatMegabytes(file.size)} MB). Vui lòng chọn file nhỏ hơn.`
    );
  }

  const pdfjs = await import('pdfjs-dist');
  if (pdfjs.GlobalWorkerOptions && !pdfjs.GlobalWorkerOptions.workerSrc) {
    const workerModule = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
    pdfjs.GlobalWorkerOptions.workerSrc = workerModule.default;
  }

  const bytes = await readFileAsUint8Array(file);
  const loadingTask = pdfjs.getDocument({ data: bytes });
  const pdfDocument = await loadingTask.promise;

  try {
    const pageCount = pdfDocument.numPages;
    const pagesToRead = Math.max(0, Math.min(pageCount, maxPages));
    const truncatedPages = pageCount > maxPages;
    const pageTexts: string[] = [];

    for (let pageNumber = 1; pageNumber <= pagesToRead; pageNumber += 1) {
      const page = await pdfDocument.getPage(pageNumber);
      const textContent = await page.getTextContent();
      const pageContent = textContent.items
        .map((item) => ('str' in item && typeof item.str === 'string' ? item.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();

      if (pageContent.length > 0) {
        pageTexts.push(pageContent);
      }
    }

    const extractedText = pageTexts.join('\n\n').trim();
    if (extractedText.length === 0) {
      throw new Error(
        'Không thể trích xuất văn bản từ file PDF này (có thể đây là PDF dạng ảnh/scan). Vui lòng dùng file PDF có lớp chữ hoặc dán văn bản trực tiếp.'
      );
    }

    return {
      text: extractedText,
      pageCount,
      truncatedPages,
    };
  } finally {
    if (typeof pdfDocument.destroy === 'function') {
      await pdfDocument.destroy();
    }
  }
}
