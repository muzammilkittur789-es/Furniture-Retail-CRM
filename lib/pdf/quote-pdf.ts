import { PDFDocument, rgb, StandardFonts, PDFPage, PDFFont, LineCapStyle } from 'pdf-lib';
import { isZkEncrypted } from '@/lib/security/zk-crypto';

export interface QuotePdfItem {
  name: string;
  material: string;
  dimensions?: string;
  more_info?: string;
  price: number;
  quantity?: number;
  image_url?: string;
}

export interface QuotePdfPayload {
  quoteId: string;
  shortRef: string;
  dateFormatted: string;
  validUntilFormatted: string;
  staffName: string;
  customerName?: string;
  customerWhatsapp: string;
  orderNotes?: string;
  advanceDeposit?: number;
  items: QuotePdfItem[];
  subtotal: number;
  discountType: 'percentage' | 'flat';
  discountValue: number;
  finalPrice: number;
  showroomName?: string;
  showroomShortCode?: string;
  showroomTagline?: string;
  showroomLogoUrl?: string | null;
  showroomSignatureUrl?: string | null;
  signatoryName?: string | null;
  signatoryTitle?: string | null;
}

// Official Lucide Indian Rupee SVG vector path
const RUPEE_SVG_PATH =
  'M 6 3 h 12 M 6 8 h 12 M 6 13 h 3 c 6.667 0 6.667 -10 0 -10 M 6 13 l 8.5 8';

/**
 * Draws the clean official Indian Rupee symbol vector (₹) + formatted number.
 * Uses exact Lucide vector path with rounded line-caps, fully aligned with digits.
 */
function drawRupeePrice(
  page: PDFPage,
  x: number,
  y: number,
  amount: number,
  fontSize: number,
  font: PDFFont,
  color: any,
  alignRight: boolean = false,
  isNegative: boolean = false
): number {
  const amountStr = Math.round(amount).toLocaleString('en-IN');
  // Optically tuned scale: matches digit cap height (0.71*size) without dominating numbers
  const scale = fontSize / 28;
  const strokeW = Math.max(1.0, fontSize * 0.088);
  const symW = 12 * scale;
  const gap = 3.5 * scale;
  const minusW = isNegative ? font.widthOfTextAtSize('-', fontSize) + 1 : 0;
  const numW = font.widthOfTextAtSize(amountStr, fontSize);
  const totalW = minusW + symW + gap + numW;

  const startX = alignRight ? x - totalW : x;
  let currentX = startX;

  // Optional minus sign for discounts
  if (isNegative) {
    page.drawText('-', {
      x: currentX,
      y,
      size: fontSize,
      font,
      color,
    });
    currentX += minusW;
  }

  // Draw clean official Indian Rupee symbol (₹) vector
  page.drawSvgPath(RUPEE_SVG_PATH, {
    x: currentX - 6 * scale,
    y: y + 21 * scale + strokeW * 0.3,
    scale,
    borderColor: color,
    borderWidth: strokeW,
    borderLineCap: LineCapStyle.Round,
  });

  currentX += symW + gap;

  // Number text
  page.drawText(amountStr, {
    x: currentX,
    y,
    size: fontSize,
    font,
    color,
  });

  return totalW;
}

/**
 * Sanitizes text so StandardFonts.Helvetica (WinAnsi) never fails on unsupported glyphs.
 */
function sanitizePdfText(text: string): string {
  return (text || '')
    .replace(/₹/g, 'Rs. ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\r?\n+/g, ' ')
    .replace(/[^\x20-\x7E\xA0-\xFF\u2022]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Fits text within a given point width in the PDF, truncating only if it genuinely overflows.
 */
function fitTextToWidth(
  font: PDFFont,
  text: string,
  fontSize: number,
  maxWidth: number
): string {
  const clean = sanitizePdfText(text);
  if (font.widthOfTextAtSize(clean, fontSize) <= maxWidth) {
    return clean;
  }
  let low = 0;
  let high = clean.length;
  let best = clean;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const candidate = clean.substring(0, mid).trimEnd() + '...';
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      best = candidate;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return best;
}

/**
 * Wraps text into crisp multi-line rows fitting maxWidth up to maxLines.
 */
function wrapTextLines(
  font: PDFFont,
  text: string,
  fontSize: number,
  maxWidth: number,
  maxLines: number = 4
): string[] {
  const clean = sanitizePdfText(text);
  if (!clean) return [];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const testLine = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(testLine, fontSize) <= maxWidth) {
      current = testLine;
    } else {
      if (current) {
        if (lines.length + 1 >= maxLines) {
          const remaining = [current, ...words.slice(i)].join(' ');
          lines.push(fitTextToWidth(font, remaining, fontSize, maxWidth));
          return lines;
        }
        lines.push(current);
        current = word;
      } else {
        lines.push(fitTextToWidth(font, word, fontSize, maxWidth));
        if (lines.length >= maxLines) return lines;
      }
    }
  }
  if (current) {
    lines.push(fitTextToWidth(font, current, fontSize, maxWidth));
  }
  return lines;
}

/**
 * Fetches and embeds an image URL or base64 into the PDF document.
 */
async function fetchAndEmbedImage(
  doc: PDFDocument,
  urlOrBase64?: string
): Promise<any | null> {
  if (!urlOrBase64) return null;

  try {
    if (urlOrBase64.startsWith('data:image/png')) {
      const base64Data = urlOrBase64.split(',')[1];
      const binaryString = atob(base64Data);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }
      return await doc.embedPng(bytes);
    }

    if (urlOrBase64.startsWith('data:image/jpeg') || urlOrBase64.startsWith('data:image/jpg')) {
      const base64Data = urlOrBase64.split(',')[1];
      const binaryString = atob(base64Data);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }
      return await doc.embedJpg(bytes);
    }

    // HTTP / HTTPS URL (SSRF-hardened: block private/internal IP ranges)
    let targetUrl = urlOrBase64;
    try {
      const parsed = new URL(targetUrl);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
      const host = parsed.hostname.toLowerCase();
      if (
        host === 'localhost' ||
        host === '::1' ||
        host.endsWith('.local') ||
        host.endsWith('.internal') ||
        /^127\./.test(host) ||
        /^10\./.test(host) ||
        /^169\.254\./.test(host) ||
        /^192\.168\./.test(host) ||
        /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
        host.startsWith('[fd') ||
        host.startsWith('[fe80')
      ) {
        return null;
      }
    } catch {
      return null;
    }

    if (targetUrl.includes('images.unsplash.com')) {
      if (targetUrl.includes('auto=format')) {
        targetUrl = targetUrl.replace(/auto=format/g, 'fm=jpg');
      } else if (!targetUrl.includes('fm=')) {
        targetUrl += (targetUrl.includes('?') ? '&' : '?') + 'fm=jpg';
      }
    }

    const res = await fetch(targetUrl, {
      headers: {
        Accept: 'image/jpeg, image/png, */*',
      },
    });
    if (!res.ok) return null;
    const arrayBuffer = await res.arrayBuffer();

    // Try JPG first then PNG
    try {
      return await doc.embedJpg(arrayBuffer);
    } catch {
      return await doc.embedPng(arrayBuffer);
    }
  } catch (err) {
    console.warn('Could not embed image in PDF:', err);
    return null;
  }
}

/**
 * Generates an official, high-resolution A4 Quote PDF with razor-sharp grid alignment
 * and executive furniture showroom typography.
 */
export async function generateQuotePdfBytes(data: QuotePdfPayload): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();

  // A4 Page Size (595.28 x 841.89 points at 72 DPI)
  let page = pdfDoc.addPage([595.28, 841.89]);
  const { width, height } = page.getSize();

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  // Palette tuned to Showroom UI
  const colorNavy = rgb(15 / 255, 23 / 255, 42 / 255); // #0F172A
  const colorSlateDark = rgb(51 / 255, 65 / 255, 85 / 255); // #334155
  const colorSlate = rgb(71 / 255, 85 / 255, 105 / 255); // #475569
  const colorMuted = rgb(100 / 255, 116 / 255, 139 / 255); // #64748B
  const colorIndigo = rgb(108 / 255, 60 / 255, 244 / 255); // #6C3CF4
  const colorIndigoSoft = rgb(238 / 255, 242 / 255, 255 / 255); // #EEF2FF
  const colorIndigoBorder = rgb(199 / 255, 210 / 255, 254 / 255); // #C7D2FE
  const colorEmeraldText = rgb(6 / 255, 95 / 255, 70 / 255); // #065F46
  const colorAmberBg = rgb(255 / 255, 251 / 255, 235 / 255); // #FFFBEB
  const colorAmberBorder = rgb(252 / 255, 211 / 255, 77 / 255); // #FCD34D
  const colorAmberTitle = rgb(146 / 255, 64 / 255, 14 / 255); // #92400E
  const colorAmberBody = rgb(120 / 255, 53 / 255, 15 / 255); // #78350F
  const colorAmberDeep = rgb(180 / 255, 83 / 255, 9 / 255); // #B45309
  const colorAmberPill = rgb(254 / 255, 243 / 255, 199 / 255); // #FEF3C7
  const colorLightBg = rgb(248 / 255, 250 / 255, 252 / 255); // #F8FAFC
  const colorTableHead = rgb(241 / 255, 245 / 255, 249 / 255); // #F1F5F9
  const colorBorder = rgb(226 / 255, 232 / 255, 240 / 255); // #E2E8F0
  const colorDivider = rgb(203 / 255, 213 / 255, 225 / 255); // #CBD5E1
  const colorWhite = rgb(1, 1, 1);

  const margin = 40;
  const rightEdge = width - margin;
  const contentWidth = width - margin * 2; // 515.28pt
  const footerReservedBottom = 78;

  const drawTopBrandAccent = (targetPage: PDFPage) => {
    targetPage.drawRectangle({
      x: 0,
      y: height - 5,
      width,
      height: 5,
      color: colorNavy,
    });
    targetPage.drawRectangle({
      x: 0,
      y: height - 7,
      width,
      height: 2,
      color: colorIndigo,
    });
  };

  drawTopBrandAccent(page);
  let currentY = height - 34;

  // 1. TOP HEADER: Framed Logo & Showroom Identity (Left) + Quotation Badge & Metadata (Right)
  const logoSize = 46;
  const showroomNameRaw = sanitizePdfText(data.showroomName || 'Alishan Furnitures');
  const showroomNameUpper = showroomNameRaw.toUpperCase();
  const showroomCode = (sanitizePdfText(data.showroomShortCode || 'AF') || 'AF')
    .slice(0, 3)
    .toUpperCase();
  const showroomSub = sanitizePdfText(
    data.showroomTagline || 'FURNITURE SHOWROOM'
  ).toUpperCase();

  const embeddedLogo = data.showroomLogoUrl
    ? await fetchAndEmbedImage(pdfDoc, data.showroomLogoUrl)
    : null;

  const logoBoxBottomY = currentY - logoSize + 10;
  if (embeddedLogo) {
    const scale = Math.min((logoSize - 6) / embeddedLogo.width, (logoSize - 6) / embeddedLogo.height);
    const drawW = embeddedLogo.width * scale;
    const drawH = embeddedLogo.height * scale;
    page.drawRectangle({
      x: margin,
      y: logoBoxBottomY,
      width: logoSize,
      height: logoSize,
      color: colorWhite,
      borderColor: colorDivider,
      borderWidth: 0.9,
    });
    page.drawImage(embeddedLogo, {
      x: margin + (logoSize - drawW) / 2,
      y: logoBoxBottomY + (logoSize - drawH) / 2,
      width: drawW,
      height: drawH,
    });
  } else {
    page.drawRectangle({
      x: margin,
      y: logoBoxBottomY,
      width: logoSize,
      height: logoSize,
      color: colorIndigo,
    });
    const codeW = fontBold.widthOfTextAtSize(showroomCode, 16);
    page.drawText(showroomCode, {
      x: margin + (logoSize - codeW) / 2,
      y: logoBoxBottomY + 17,
      size: 16,
      font: fontBold,
      color: colorWhite,
    });
  }

  const brandTextX = margin + logoSize + 14;
  const maxBrandTextW = 285;
  page.drawText(fitTextToWidth(fontBold, showroomNameUpper, 16.5, maxBrandTextW), {
    x: brandTextX,
    y: currentY - 3,
    size: 16.5,
    font: fontBold,
    color: colorNavy,
  });

  page.drawText(fitTextToWidth(fontBold, showroomSub, 7.5, maxBrandTextW), {
    x: brandTextX,
    y: currentY - 17,
    size: 7.5,
    font: fontBold,
    color: colorIndigo,
  });

  page.drawText('Official Showroom Estimate & Specification Sheet', {
    x: brandTextX,
    y: currentY - 29,
    size: 7.5,
    font: fontRegular,
    color: colorMuted,
  });

  // Top Right Stack (flush right to rightEdge)
  const pillText = 'PRICE QUOTATION';
  const pillW = 94;
  const pillH = 17;
  const pillX = rightEdge - pillW;
  page.drawRectangle({
    x: pillX,
    y: currentY - 7,
    width: pillW,
    height: pillH,
    color: colorIndigoSoft,
    borderColor: colorIndigoBorder,
    borderWidth: 0.9,
  });
  page.drawText(pillText, {
    x: pillX + (pillW - fontBold.widthOfTextAtSize(pillText, 7)) / 2,
    y: currentY - 1,
    size: 7,
    font: fontBold,
    color: colorIndigo,
  });

  const refText = `Quote #${sanitizePdfText(data.shortRef)}`;
  page.drawText(refText, {
    x: rightEdge - fontBold.widthOfTextAtSize(refText, 10.5),
    y: currentY - 21,
    size: 10.5,
    font: fontBold,
    color: colorNavy,
  });

  const dateText = `Issued: ${sanitizePdfText(data.dateFormatted)}`;
  page.drawText(dateText, {
    x: rightEdge - fontRegular.widthOfTextAtSize(dateText, 8),
    y: currentY - 33,
    size: 8,
    font: fontRegular,
    color: colorMuted,
  });

  currentY -= 46;
  page.drawLine({
    start: { x: margin, y: currentY },
    end: { x: rightEdge, y: currentY },
    thickness: 0.8,
    color: colorBorder,
  });

  currentY -= 14;

  // 2. STRUCTURED TWO-COLUMN CLIENT & QUOTATION METADATA CARD
  const metaH = 56;
  const metaBottomY = currentY - metaH;
  const midDividerX = margin + contentWidth * 0.52;

  page.drawRectangle({
    x: margin,
    y: metaBottomY,
    width: contentWidth,
    height: metaH,
    color: colorLightBg,
    borderColor: colorBorder,
    borderWidth: 0.9,
  });
  // Subtle indigo accent edge on left
  page.drawRectangle({
    x: margin,
    y: metaBottomY,
    width: 3,
    height: metaH,
    color: colorIndigo,
  });
  // Crisp center vertical divider
  page.drawLine({
    start: { x: midDividerX, y: metaBottomY + 10 },
    end: { x: midDividerX, y: currentY - 10 },
    thickness: 0.75,
    color: colorBorder,
  });

  // Left Panel: Prepared For Client
  const leftMetaX = margin + 15;
  const maxClientW = midDividerX - leftMetaX - 14;
  page.drawText('PREPARED FOR', {
    x: leftMetaX,
    y: currentY - 14,
    size: 7,
    font: fontBold,
    color: colorMuted,
  });
  const clientNameDisplay = sanitizePdfText(data.customerName?.trim() || 'Showroom Walk-in Client');
  page.drawText(fitTextToWidth(fontBold, clientNameDisplay, 11, maxClientW), {
    x: leftMetaX,
    y: currentY - 29,
    size: 11,
    font: fontBold,
    color: colorNavy,
  });
  const cleanDigitsMeta = (data.customerWhatsapp || '').replace(/\D/g, '');
  const clientSubLine =
    cleanDigitsMeta.length >= 10
      ? `WhatsApp: ••••${cleanDigitsMeta.slice(-4)}`
      : 'Walk-in Showroom Consultation';
  page.drawText(clientSubLine, {
    x: leftMetaX,
    y: currentY - 43,
    size: 8,
    font: fontRegular,
    color: colorSlate,
  });

  // Right Panel: Quotation Details
  const rightMetaX = midDividerX + 16;
  const rightMetaEdge = rightEdge - 14;
  page.drawText('QUOTATION DETAILS', {
    x: rightMetaX,
    y: currentY - 14,
    size: 7,
    font: fontBold,
    color: colorMuted,
  });

  page.drawText('Sales Advisor', {
    x: rightMetaX,
    y: currentY - 29,
    size: 8,
    font: fontRegular,
    color: colorSlate,
  });
  const staffDisplay = fitTextToWidth(
    fontBold,
    data.staffName || 'Showroom Staff',
    8.5,
    rightMetaEdge - rightMetaX - 68
  );
  page.drawText(staffDisplay, {
    x: rightMetaEdge - fontBold.widthOfTextAtSize(staffDisplay, 8.5),
    y: currentY - 29,
    size: 8.5,
    font: fontBold,
    color: colorNavy,
  });

  page.drawText('Valid Until', {
    x: rightMetaX,
    y: currentY - 43,
    size: 8,
    font: fontRegular,
    color: colorSlate,
  });
  const validDisplay = fitTextToWidth(
    fontBold,
    data.validUntilFormatted || '7 Days',
    8.5,
    rightMetaEdge - rightMetaX - 58
  );
  page.drawText(validDisplay, {
    x: rightMetaEdge - fontBold.widthOfTextAtSize(validDisplay, 8.5),
    y: currentY - 43,
    size: 8.5,
    font: fontBold,
    color: colorIndigo,
  });

  currentY = metaBottomY - 20;

  // 3. ITEMIZED FURNITURE SCHEDULE TABLE
  const totalItemsCount = data.items.reduce((acc, it) => acc + (it.quantity || 1), 0);
  const colQtyCenterX = rightEdge - 115;
  const colAmtRightX = rightEdge - 12;

  const drawScheduleHeader = (p: PDFPage, yTop: number, cont: boolean = false) => {
    const hdrH = 24;
    p.drawRectangle({
      x: margin,
      y: yTop - hdrH,
      width: contentWidth,
      height: hdrH,
      color: colorTableHead,
      borderColor: colorDivider,
      borderWidth: 0.85,
    });
    const col1Label = cont
      ? `SELECTED ITEMS (${totalItemsCount}) - CONTINUED`
      : `SELECTED ITEMS (${totalItemsCount}) & SPECIFICATIONS`;
    p.drawText(col1Label, {
      x: margin + 12,
      y: yTop - 15,
      size: 7.5,
      font: fontBold,
      color: colorSlateDark,
    });
    const qtyLbl = 'QTY';
    p.drawText(qtyLbl, {
      x: colQtyCenterX - fontBold.widthOfTextAtSize(qtyLbl, 7.5) / 2,
      y: yTop - 15,
      size: 7.5,
      font: fontBold,
      color: colorSlateDark,
    });
    const amtLbl = 'AMOUNT';
    p.drawText(amtLbl, {
      x: colAmtRightX - fontBold.widthOfTextAtSize(amtLbl, 7.5),
      y: yTop - 15,
      size: 7.5,
      font: fontBold,
      color: colorSlateDark,
    });
    return yTop - hdrH;
  };

  currentY = drawScheduleHeader(page, currentY, false);

  // 4. TABLE ROWS
  for (let i = 0; i < data.items.length; i++) {
    const item = data.items[i];
    const qty = item.quantity && item.quantity > 1 ? item.quantity : 1;
    const itemTotal = item.price * qty;

    const thumbSize = 48;
    const thumbX = margin + 12;
    const textStartX = thumbX + thumbSize + 12;
    const maxDetailWidth = colQtyCenterX - 24 - textStartX;

    const displayName = fitTextToWidth(fontBold, item.name || 'Furniture Piece', 11, maxDetailWidth);
    const matLine = fitTextToWidth(
      fontRegular,
      `Material: ${item.material || 'Solid Wood & Premium Finish'}`,
      8,
      maxDetailWidth
    );
    const sizeLine = item.dimensions
      ? fitTextToWidth(fontBold, `Dimensions: ${item.dimensions}`, 8, maxDetailWidth)
      : '';
    const infoLines = item.more_info
      ? wrapTextLines(fontRegular, item.more_info, 7.8, maxDetailWidth, 2)
      : [];

    // Dynamic height keeping consistent top & bottom breathing room
    let textBlockH = 12 + 12; // Title + Material
    if (sizeLine) textBlockH += 12;
    if (infoLines.length > 0) textBlockH += infoLines.length * 10.5;
    const itemRowH = Math.max(68, textBlockH + 22);

    // Page break if row won't fit comfortably above footer
    if (currentY - itemRowH < footerReservedBottom + 20) {
      page = pdfDoc.addPage([595.28, 841.89]);
      drawTopBrandAccent(page);
      currentY = height - 38;
      currentY = drawScheduleHeader(page, currentY, true);
    }

    const rowBottomY = currentY - itemRowH;
    // Zebra tint subtly on odd rows for crisp scanability
    if (i % 2 === 1) {
      page.drawRectangle({
        x: margin,
        y: rowBottomY,
        width: contentWidth,
        height: itemRowH,
        color: rgb(251 / 255, 252 / 255, 254 / 255),
      });
    }

    // Left, Right & Bottom table borders
    page.drawLine({
      start: { x: margin, y: currentY },
      end: { x: margin, y: rowBottomY },
      thickness: 0.85,
      color: colorDivider,
    });
    page.drawLine({
      start: { x: rightEdge, y: currentY },
      end: { x: rightEdge, y: rowBottomY },
      thickness: 0.85,
      color: colorDivider,
    });
    page.drawLine({
      start: { x: margin, y: rowBottomY },
      end: { x: rightEdge, y: rowBottomY },
      thickness: i === data.items.length - 1 ? 0.85 : 0.6,
      color: i === data.items.length - 1 ? colorDivider : colorBorder,
    });

    // Thumbnail vertically centered
    const thumbY = rowBottomY + (itemRowH - thumbSize) / 2;
    const embeddedImg = await fetchAndEmbedImage(pdfDoc, item.image_url);
    if (embeddedImg) {
      page.drawImage(embeddedImg, {
        x: thumbX,
        y: thumbY,
        width: thumbSize,
        height: thumbSize,
      });
      page.drawRectangle({
        x: thumbX,
        y: thumbY,
        width: thumbSize,
        height: thumbSize,
        borderColor: colorDivider,
        borderWidth: 0.8,
      });
    } else {
      page.drawRectangle({
        x: thumbX,
        y: thumbY,
        width: thumbSize,
        height: thumbSize,
        color: colorTableHead,
        borderColor: colorDivider,
        borderWidth: 0.8,
      });
      const cW = fontBold.widthOfTextAtSize(showroomCode, 13);
      page.drawText(showroomCode, {
        x: thumbX + (thumbSize - cW) / 2,
        y: thumbY + (thumbSize - 10) / 2,
        size: 13,
        font: fontBold,
        color: colorMuted,
      });
    }

    // Text stack anchored cleanly from top padding
    let textY = currentY - 19;
    page.drawText(displayName, {
      x: textStartX,
      y: textY,
      size: 11,
      font: fontBold,
      color: colorNavy,
    });
    textY -= 13;

    page.drawText(matLine, {
      x: textStartX,
      y: textY,
      size: 8,
      font: fontRegular,
      color: colorSlate,
    });
    textY -= 12;

    if (sizeLine) {
      page.drawText(sizeLine, {
        x: textStartX,
        y: textY,
        size: 8,
        font: fontBold,
        color: colorIndigo,
      });
      textY -= 11;
    }

    for (const infLine of infoLines) {
      page.drawText(infLine, {
        x: textStartX,
        y: textY,
        size: 7.8,
        font: fontRegular,
        color: colorMuted,
      });
      textY -= 10.5;
    }

    // QTY column centered cleanly
    const qtyStr = String(qty);
    const qtyBaselineY = currentY - 24;
    page.drawText(qtyStr, {
      x: colQtyCenterX - fontBold.widthOfTextAtSize(qtyStr, 9.5) / 2,
      y: qtyBaselineY,
      size: 9.5,
      font: fontBold,
      color: colorNavy,
    });
    if (qty > 1) {
      const eachLabel = `Rs.${Math.round(item.price).toLocaleString('en-IN')} ea`;
      const fittedEach = fitTextToWidth(fontRegular, eachLabel, 7, 74);
      page.drawText(fittedEach, {
        x: colQtyCenterX - fontRegular.widthOfTextAtSize(fittedEach, 7) / 2,
        y: qtyBaselineY - 11,
        size: 7,
        font: fontRegular,
        color: colorMuted,
      });
    }

    // AMOUNT column right-aligned strictly to colAmtRightX
    drawRupeePrice(
      page,
      colAmtRightX,
      currentY - 25,
      itemTotal,
      12.5,
      fontBold,
      colorNavy,
      true
    );

    currentY = rowBottomY;
  }

  currentY -= 20;

  // 5. LOWER BALANCED 2-COLUMN SECTION (Left: Notes + Terms | Right: Financial Summary + Signatory)
  const colGutter = 18;
  const leftColW = 248;
  const rightColW = contentWidth - leftColW - colGutter; // 249.28pt
  const leftColX = margin;
  const rightColX = margin + leftColW + colGutter;

  // Pre-compute heights so we break page cleanly if needed
  const hasNotes = Boolean(data.orderNotes && sanitizePdfText(data.orderNotes));
  const noteLines = hasNotes
    ? wrapTextLines(fontRegular, `"${data.orderNotes!.trim()}"`, 8, leftColW - 24, 5)
    : [];
  const notesCardH = hasNotes ? 26 + noteLines.length * 11.5 : 0;

  const termsBodyLines = wrapTextLines(
    fontRegular,
    'Quotation prices are valid for 7 days from issue date. Inventory reservation is confirmed upon advance token payment or order booking at the showroom, subject to availability.',
    7.8,
    leftColW - 24,
    5
  );
  const termsCardH = 30 + termsBodyLines.length * 11;
  const leftStackH = (hasNotes ? notesCardH + 12 : 0) + termsCardH;

  const savings = Math.max(0, data.subtotal - data.finalPrice);
  const advance = data.advanceDeposit || 0;
  let finBoxH = 66; // Items Subtotal + Divider + Final Total
  if (savings > 0) finBoxH += 20;
  if (advance > 0) finBoxH += 54; // Advance line + Balance Due bar

  const embeddedSignature = data.showroomSignatureUrl
    ? await fetchAndEmbedImage(pdfDoc, data.showroomSignatureUrl)
    : null;
  const hasSignatory = Boolean(embeddedSignature || data.signatoryName?.trim());
  const sigBlockH = hasSignatory ? 84 : 0;
  const rightStackH = finBoxH + (hasSignatory ? sigBlockH + 20 : 0);

  const lowerSectionH = Math.max(leftStackH, rightStackH);
  if (currentY - lowerSectionH < footerReservedBottom) {
    page = pdfDoc.addPage([595.28, 841.89]);
    drawTopBrandAccent(page);
    currentY = height - 42;
  }

  const sectionTopY = currentY;
  let leftY = sectionTopY;

  // LEFT COLUMN: Notes & Terms Cards
  if (hasNotes) {
    const nBottomY = leftY - notesCardH;
    page.drawRectangle({
      x: leftColX,
      y: nBottomY,
      width: leftColW,
      height: notesCardH,
      color: colorLightBg,
      borderColor: colorBorder,
      borderWidth: 0.85,
    });
    page.drawRectangle({
      x: leftColX,
      y: nBottomY,
      width: 3,
      height: notesCardH,
      color: colorIndigo,
    });
    page.drawText('CUSTOMIZATIONS & DELIVERY NOTES', {
      x: leftColX + 12,
      y: leftY - 14,
      size: 7,
      font: fontBold,
      color: colorIndigo,
    });
    let nlY = leftY - 27;
    for (const nLine of noteLines) {
      page.drawText(nLine, {
        x: leftColX + 12,
        y: nlY,
        size: 8,
        font: fontRegular,
        color: colorNavy,
      });
      nlY -= 11.5;
    }
    leftY = nBottomY - 12;
  }

  // Terms & Validity Card (clean amber left bar, crisp typography - zero awkward icon glitches)
  const tBottomY = leftY - termsCardH;
  page.drawRectangle({
    x: leftColX,
    y: tBottomY,
    width: leftColW,
    height: termsCardH,
    color: colorAmberBg,
    borderColor: colorAmberBorder,
    borderWidth: 0.9,
  });
  page.drawRectangle({
    x: leftColX,
    y: tBottomY,
    width: 3,
    height: termsCardH,
    color: colorAmberDeep,
  });

  page.drawText('ESTIMATE VALIDITY', {
    x: leftColX + 12,
    y: leftY - 15,
    size: 7.5,
    font: fontBold,
    color: colorAmberTitle,
  });

  const validTag = fitTextToWidth(
    fontBold,
    `Till ${data.validUntilFormatted || '7 Days'}`,
    7,
    leftColW - 115
  );
  const tagW = fontBold.widthOfTextAtSize(validTag, 7) + 10;
  const tagX = leftColX + leftColW - 10 - tagW;
  page.drawRectangle({
    x: tagX,
    y: leftY - 18,
    width: tagW,
    height: 13,
    color: colorAmberPill,
  });
  page.drawText(validTag, {
    x: tagX + 5,
    y: leftY - 14,
    size: 7,
    font: fontBold,
    color: colorAmberBody,
  });

  let tlY = leftY - 29;
  for (const tLine of termsBodyLines) {
    page.drawText(tLine, {
      x: leftColX + 12,
      y: tlY,
      size: 7.8,
      font: fontRegular,
      color: colorAmberBody,
    });
    tlY -= 11;
  }
  leftY = tBottomY;

  // RIGHT COLUMN: Financial Summary Card + Signatory Block
  const finBottomY = sectionTopY - finBoxH;
  const finPadX = 14;
  const finLeftX = rightColX + finPadX;
  const finRightX = rightColX + rightColW - finPadX;

  page.drawRectangle({
    x: rightColX,
    y: finBottomY,
    width: rightColW,
    height: finBoxH,
    color: colorLightBg,
    borderColor: colorDivider,
    borderWidth: 0.9,
  });

  let fY = sectionTopY - 18;
  page.drawText('Items Subtotal', {
    x: finLeftX,
    y: fY,
    size: 9,
    font: fontRegular,
    color: colorSlateDark,
  });
  drawRupeePrice(page, finRightX, fY, data.subtotal, 10.5, fontBold, colorNavy, true);
  fY -= 19;

  if (savings > 0) {
    const discLabel =
      data.discountType === 'percentage' && data.discountValue > 0
        ? `Showroom Privilege (${data.discountValue}%)`
        : 'Showroom Discount';
    page.drawText(fitTextToWidth(fontBold, discLabel, 8.5, 130), {
      x: finLeftX,
      y: fY,
      size: 8.5,
      font: fontBold,
      color: colorEmeraldText,
    });
    drawRupeePrice(page, finRightX, fY, savings, 10, fontBold, colorEmeraldText, true, true);
    fY -= 19;
  }

  page.drawLine({
    start: { x: finLeftX, y: fY + 7 },
    end: { x: finRightX, y: fY + 7 },
    thickness: 0.8,
    color: colorDivider,
  });
  fY -= 7;

  page.drawText('FINAL TOTAL', {
    x: finLeftX,
    y: fY + 2,
    size: 8.5,
    font: fontBold,
    color: colorIndigo,
  });
  page.drawText('Delivery & all taxes included', {
    x: finLeftX,
    y: fY - 8,
    size: 7,
    font: fontRegular,
    color: colorMuted,
  });
  drawRupeePrice(page, finRightX, fY - 4, data.finalPrice, 15.5, fontBold, colorNavy, true);
  fY -= 24;

  if (advance > 0) {
    const balance = Math.max(0, data.finalPrice - advance);
    page.drawLine({
      start: { x: finLeftX, y: fY + 8 },
      end: { x: finRightX, y: fY + 8 },
      thickness: 0.6,
      color: colorBorder,
    });
    page.drawText('Advance Token Paid', {
      x: finLeftX,
      y: fY - 3,
      size: 8.5,
      font: fontBold,
      color: colorEmeraldText,
    });
    drawRupeePrice(page, finRightX, fY - 3, advance, 10, fontBold, colorEmeraldText, true, true);

    const balBandH = 27;
    page.drawRectangle({
      x: rightColX,
      y: finBottomY,
      width: rightColW,
      height: balBandH,
      color: colorAmberBg,
      borderColor: colorAmberBorder,
      borderWidth: 0.9,
    });
    page.drawText('BALANCE DUE ON DELIVERY', {
      x: finLeftX,
      y: finBottomY + 10,
      size: 7.5,
      font: fontBold,
      color: colorAmberTitle,
    });
    drawRupeePrice(page, finRightX, finBottomY + 9, balance, 11.5, fontBold, colorAmberDeep, true);
  }

  let rightY = finBottomY;

  // Authorized Signature Block neatly anchored below Financial Summary inside Right Column
  if (hasSignatory) {
    rightY -= 20;
    const sigLineW = 185;
    const sigLineLeft = rightEdge - sigLineW;

    const forLabel = fitTextToWidth(
      fontBold,
      `For ${showroomNameRaw}`,
      8,
      rightColW
    );
    page.drawText(forLabel, {
      x: rightEdge - fontBold.widthOfTextAtSize(forLabel, 8),
      y: rightY,
      size: 8,
      font: fontBold,
      color: colorSlate,
    });

    if (embeddedSignature) {
      const sigScale = Math.min(135 / embeddedSignature.width, 36 / embeddedSignature.height);
      const drawW = embeddedSignature.width * sigScale;
      const drawH = embeddedSignature.height * sigScale;
      page.drawImage(embeddedSignature, {
        x: rightEdge - drawW - 6,
        y: rightY - 43 + (36 - drawH) / 2,
        width: drawW,
        height: drawH,
      });
    }

    const sigRuleY = rightY - 46;
    page.drawLine({
      start: { x: sigLineLeft, y: sigRuleY },
      end: { x: rightEdge, y: sigRuleY },
      thickness: 0.85,
      color: colorDivider,
    });

    let labelY = sigRuleY - 12;
    if (data.signatoryName && data.signatoryName.trim()) {
      const sName = fitTextToWidth(fontBold, data.signatoryName.trim(), 9, rightColW);
      page.drawText(sName, {
        x: rightEdge - fontBold.widthOfTextAtSize(sName, 9),
        y: labelY,
        size: 9,
        font: fontBold,
        color: colorNavy,
      });
      labelY -= 11;
    }

    const sTitle = fitTextToWidth(
      fontBold,
      (data.signatoryTitle?.trim() || 'Authorized Signatory').toUpperCase(),
      7,
      rightColW
    );
    page.drawText(sTitle, {
      x: rightEdge - fontBold.widthOfTextAtSize(sTitle, 7),
      y: labelY,
      size: 7,
      font: fontBold,
      color: colorMuted,
    });

    rightY = labelY - 6;
  }

  // 6. EXECUTIVE FOOTER STRIP (Anchored cleanly at bottom if room allows, else right below lower blocks)
  const contentLowestY = Math.min(leftY, rightY);
  const footerH = 44;
  const idealFooterTopY = 74;
  const footerTopY =
    contentLowestY - 18 >= idealFooterTopY ? idealFooterTopY : contentLowestY - 18;

  if (footerTopY - footerH < 24) {
    page = pdfDoc.addPage([595.28, 841.89]);
    drawTopBrandAccent(page);
  }

  const finalFooterTopY = footerTopY - footerH < 24 ? idealFooterTopY : footerTopY;

  page.drawRectangle({
    x: margin,
    y: finalFooterTopY - footerH,
    width: contentWidth,
    height: footerH,
    color: colorLightBg,
    borderColor: colorBorder,
    borderWidth: 0.85,
  });

  const thankYouText = fitTextToWidth(
    fontBold,
    `Thank you for visiting ${showroomNameRaw}!`,
    10,
    contentWidth - 24
  );
  page.drawText(thankYouText, {
    x: margin + (contentWidth - fontBold.widthOfTextAtSize(thankYouText, 10)) / 2,
    y: finalFooterTopY - 18,
    size: 10,
    font: fontBold,
    color: colorNavy,
  });

  const cleanDigits = (data.customerWhatsapp || '').replace(/\D/g, '');
  const hasPhone = cleanDigits.length >= 10;
  const last4 = cleanDigits.slice(-4);
  const forCustomer = data.customerName?.trim()
    ? hasPhone
      ? `${sanitizePdfText(data.customerName.trim())} (WhatsApp: ••••${last4})`
      : sanitizePdfText(data.customerName.trim())
    : hasPhone
    ? `WhatsApp ending in ••••${last4}`
    : 'Showroom Walk-in Customer';
  const footerSubText = fitTextToWidth(
    fontRegular,
    `This quote was prepared for ${forCustomer}. Please contact us if you need any assistance.`,
    7.8,
    contentWidth - 24
  );
  page.drawText(footerSubText, {
    x: margin + (contentWidth - fontRegular.widthOfTextAtSize(footerSubText, 7.8)) / 2,
    y: finalFooterTopY - 32,
    size: 7.8,
    font: fontRegular,
    color: colorSlate,
  });

  const pdfBytes = await pdfDoc.save();
  return pdfBytes;
}

/**
 * Generates an official, high-resolution A4 Quote PDF Blob.
 */
export async function generateQuotePdfBlob(data: QuotePdfPayload): Promise<Blob> {
  const bytes = await generateQuotePdfBytes(data);
  return new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
}

/**
 * Normalizes any StoredQuote or DB quote record into a complete QuotePdfPayload.
 */
export function formatQuoteToPdfPayload(
  quote: any,
  showroom?: { name?: string; short_code?: string; tagline?: string }
): QuotePdfPayload {
  const shortRef = (quote.id || 'REF00000').slice(0, 8).toUpperCase();
  const createdDate = quote.created_at ? new Date(quote.created_at) : new Date();

  const dateFormatted = createdDate.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const validUntilFormatted = new Date(createdDate.getTime() + 7 * 24 * 60 * 60 * 1000).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  const staffName = quote.staffName || quote.staff?.name || 'Showroom Staff';
  const rawName = quote.customer_name || quote.customerName || 'Walk-in Customer';
  const customerName = isZkEncrypted(rawName) ? 'Valued Customer' : rawName;
  const rawWhatsapp = quote.customer_whatsapp || quote.customerWhatsapp || '';
  const customerWhatsapp = isZkEncrypted(rawWhatsapp) ? '' : rawWhatsapp;
  const rawOrderNotes = quote.order_notes || quote.orderNotes;
  const safeOrderNotes = rawOrderNotes && !isZkEncrypted(rawOrderNotes) ? rawOrderNotes : undefined;

  const rawItems = quote.items || quote.quote_items || [];
  let items: QuotePdfItem[] = [];

  if (Array.isArray(rawItems) && rawItems.length > 0) {
    items = rawItems.map((it: any) => {
      const prod = it.product || it;
      const qty = it.quantity || 1;
      return {
        name: prod.name || it.name || 'Showroom Furniture Piece',
        material: prod.material || it.material || 'Solid Teak Wood & Premium Upholstery',
        dimensions: prod.dimensions || it.dimensions || undefined,
        more_info: prod.more_info || it.more_info || undefined,
        price: Number(it.price_at_time || it.price || prod.price || 0),
        quantity: qty,
        image_url: prod.image_url || it.image_url || undefined,
      };
    });
  }

  // Fallback if items array was empty
  if (items.length === 0) {
    items = [
      {
        name: quote.itemsSummary || 'Handcrafted Luxury Furniture',
        material: 'Premium Solid Wood & Showroom Quality Finish',
        price: Number(quote.final_price || quote.finalPrice || 0),
        quantity: quote.itemsCount || 1,
      },
    ];
  }

  const subtotal = Number(quote.subtotal || quote.final_price || quote.finalPrice || 0);
  const discountType = (quote.discount_type || quote.discountType || 'percentage') as 'percentage' | 'flat';
  const discountValue = Number(quote.discount_value || quote.discountValue || 0);
  const finalPrice = Number(quote.final_price || quote.finalPrice || subtotal);

  return {
    quoteId: quote.id,
    shortRef,
    dateFormatted,
    validUntilFormatted,
    staffName,
    customerName,
    customerWhatsapp,
    orderNotes: safeOrderNotes,
    advanceDeposit: quote.advance_deposit || quote.advanceDeposit ? Number(quote.advance_deposit || quote.advanceDeposit) : undefined,
    items,
    subtotal,
    discountType,
    discountValue,
    finalPrice,
    showroomName: showroom?.name,
    showroomShortCode: showroom?.short_code,
    showroomTagline: showroom?.tagline,
    showroomLogoUrl: (showroom as any)?.logo_url ?? null,
    showroomSignatureUrl: (showroom as any)?.signature_url ?? null,
    signatoryName: (showroom as any)?.signatory_name ?? null,
    signatoryTitle: (showroom as any)?.signatory_title ?? null,
  };
}
