import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFPage,
} from 'pdf-lib';
import type {
  AssemblyInstruction,
  GeneralPath,
  LinePath,
  RectPath,
  RoundedRectPath,
  TemplateDocument,
  TemplateElement,
  TemplateElementRole,
  TemplateMetadata,
  TemplatePage,
  TextElement,
} from '../template-generator';
import {mmToPdfPoints} from '../validation';

const STROKE_WIDTH_PT = mmToPdfPoints(0.25);
const BLACK = rgb(0, 0, 0);
const DARK_GRAY = rgb(0.35, 0.35, 0.35);

const GUIDE_ROLES = new Set<TemplateElementRole>(['guide', 'slot', 'glue']);
const DASH_FOLD = [mmToPdfPoints(2), mmToPdfPoints(1)];
const DASH_GUIDE = [mmToPdfPoints(0.5), mmToPdfPoints(1)];

const toX = (xMm: number): number => mmToPdfPoints(xMm);
const toY = (yMm: number, pageHeightMm: number): number =>
  mmToPdfPoints(pageHeightMm - yMm);

const getStrokeStyle = (role: TemplateElementRole) => {
  const isGuide = GUIDE_ROLES.has(role);
  return {
    color: isGuide ? DARK_GRAY : BLACK,
    dashArray: role === 'fold' ? DASH_FOLD : isGuide ? DASH_GUIDE : undefined,
  };
};

const drawLineElement = (
  pdfPage: PDFPage,
  element: LinePath,
  pageHeightMm: number,
): void => {
  const {color, dashArray} = getStrokeStyle(element.role);
  pdfPage.drawLine({
    start: {x: toX(element.from.xMm), y: toY(element.from.yMm, pageHeightMm)},
    end: {x: toX(element.to.xMm), y: toY(element.to.yMm, pageHeightMm)},
    thickness: STROKE_WIDTH_PT,
    color,
    dashArray,
  });
};

const drawRectElement = (
  pdfPage: PDFPage,
  element: RectPath,
  pageHeightMm: number,
): void => {
  const {color, dashArray} = getStrokeStyle(element.role);
  pdfPage.drawRectangle({
    x: toX(element.origin.xMm),
    y: toY(element.origin.yMm + element.heightMm, pageHeightMm),
    width: mmToPdfPoints(element.widthMm),
    height: mmToPdfPoints(element.heightMm),
    borderWidth: STROKE_WIDTH_PT,
    borderColor: color,
    borderDashArray: dashArray,
  });
};

const drawRoundedRectElement = (
  pdfPage: PDFPage,
  element: RoundedRectPath,
  pageHeightMm: number,
): void => {
  const {color, dashArray} = getStrokeStyle(element.role);
  const w = mmToPdfPoints(element.widthMm);
  const h = mmToPdfPoints(element.heightMm);
  const r = mmToPdfPoints(
    Math.min(
      Math.max(element.cornerRadiusMm, 0),
      element.widthMm / 2,
      element.heightMm / 2,
    ),
  );
  // In pdf-lib, drawSvgPath treats +y as downward from (x, y).
  const svgPath = [
    `M ${r} 0`,
    `L ${w - r} 0`,
    `A ${r} ${r} 0 0 1 ${w} ${r}`,
    `L ${w} ${h - r}`,
    `A ${r} ${r} 0 0 1 ${w - r} ${h}`,
    `L ${r} ${h}`,
    `A ${r} ${r} 0 0 1 0 ${h - r}`,
    `L 0 ${r}`,
    `A ${r} ${r} 0 0 1 ${r} 0`,
    'Z',
  ].join(' ');

  pdfPage.drawSvgPath(svgPath, {
    x: toX(element.origin.xMm),
    y: toY(element.origin.yMm, pageHeightMm),
    borderWidth: STROKE_WIDTH_PT,
    borderColor: color,
    borderDashArray: dashArray,
  });
};

const drawGeneralElement = (
  pdfPage: PDFPage,
  element: GeneralPath,
  pageHeightMm: number,
): void => {
  const {color, dashArray} = getStrokeStyle(element.role);
  for (let i = 1; i < element.points.length; i += 1) {
    const prev = element.points[i - 1];
    const curr = element.points[i];
    pdfPage.drawLine({
      start: {x: toX(prev.xMm), y: toY(prev.yMm, pageHeightMm)},
      end: {x: toX(curr.xMm), y: toY(curr.yMm, pageHeightMm)},
      thickness: STROKE_WIDTH_PT,
      color,
      dashArray,
    });
  }
};

const drawTextElement = (
  pdfPage: PDFPage,
  element: TextElement,
  pageHeightMm: number,
  font: PDFFont,
): void => {
  pdfPage.drawText(element.fallbackText, {
    x: toX(element.origin.xMm),
    y: toY(element.origin.yMm, pageHeightMm),
    size: mmToPdfPoints(element.sizeMm),
    font,
    color: BLACK,
  });
};

const drawElement = (
  pdfPage: PDFPage,
  element: TemplateElement,
  pageHeightMm: number,
  font: PDFFont,
): void => {
  switch (element.kind) {
    case 'line':
      drawLineElement(pdfPage, element, pageHeightMm);
      break;
    case 'rect':
      drawRectElement(pdfPage, element, pageHeightMm);
      break;
    case 'rounded-rect':
      drawRoundedRectElement(pdfPage, element, pageHeightMm);
      break;
    case 'general':
      drawGeneralElement(pdfPage, element, pageHeightMm);
      break;
    case 'text':
      drawTextElement(pdfPage, element, pageHeightMm, font);
      break;
  }
};

const renderTemplatePage = (
  pdfDoc: PDFDocument,
  page: TemplatePage,
  font: PDFFont,
): void => {
  const pdfPage = pdfDoc.addPage([
    mmToPdfPoints(page.widthMm),
    mmToPdfPoints(page.heightMm),
  ]);

  for (const element of page.elements) {
    drawElement(pdfPage, element, page.heightMm, font);
  }
};

const renderInstructionsPage = (
  pdfDoc: PDFDocument,
  pageSizeMm: {widthMm: number; heightMm: number},
  instructions: AssemblyInstruction[],
  metadata: TemplateMetadata,
  regularFont: PDFFont,
  boldFont: PDFFont,
): void => {
  const pdfPage = pdfDoc.addPage([
    mmToPdfPoints(pageSizeMm.widthMm),
    mmToPdfPoints(pageSizeMm.heightMm),
  ]);
  const marginX = mmToPdfPoints(15);
  let cursorY = mmToPdfPoints(pageSizeMm.heightMm - 20);

  const writeLine = (
    text: string,
    options?: {font?: PDFFont; sizePt?: number; gapPt?: number},
  ) => {
    const size = options?.sizePt ?? 11;
    pdfPage.drawText(text, {
      x: marginX,
      y: cursorY,
      size,
      font: options?.font ?? regularFont,
      color: BLACK,
    });
    cursorY -= options?.gapPt ?? size + 7;
  };

  writeLine('Assembly Instructions', {
    font: boldFont,
    sizePt: 18,
    gapPt: 28,
  });

  const sortedSteps = [...instructions].sort((a, b) => a.step - b.step);
  for (const instruction of sortedSteps) {
    writeLine(`${instruction.step}. ${instruction.fallbackText}`, {gapPt: 20});
  }

  cursorY -= 16;
  writeLine('Template Metadata', {font: boldFont, sizePt: 14, gapPt: 22});
  writeLine(`Template version: ${metadata.templateVersion}`);
  writeLine(`Phone model: ${metadata.generatedForModel}`);
  writeLine(`Page size: ${metadata.pageSize}`);
  writeLine(
    `Phone body: ${metadata.phoneBodyWidthMm} x ${metadata.phoneBodyHeightMm} x ${metadata.phoneThicknessMm} mm`,
  );
  writeLine(`Eye-to-screen distance: ${metadata.eyeToScreenDistanceMm} mm`);
  writeLine(`Cardboard thickness: ${metadata.cardboardThicknessMm} mm`);

  writeLine('Print at 100% scale (Actual Size). Do not fit to page.', {
    font: boldFont,
    sizePt: 10,
    gapPt: 14,
  });
  writeLine('Measure the 50 mm square before cutting.', {
    font: boldFont,
    sizePt: 10,
    gapPt: 16,
  });
};

export const renderTemplatePdf = async (
  document: TemplateDocument,
): Promise<Uint8Array> => {
  const pdfDoc = await PDFDocument.create();
  const {metadata} = document;

  pdfDoc.setTitle(
    `hphvision cardboard template - ${metadata.generatedForModel}`,
  );
  pdfDoc.setSubject(
    [
      `templateVersion=${metadata.templateVersion}`,
      `pageSize=${metadata.pageSize}`,
      `eyeToScreenDistanceMm=${metadata.eyeToScreenDistanceMm}`,
      `cardboardThicknessMm=${metadata.cardboardThicknessMm}`,
    ].join('; '),
  );
  pdfDoc.setKeywords([
    metadata.templateVersion,
    metadata.generatedForModel,
    metadata.pageSize,
    `${metadata.eyeToScreenDistanceMm}mm`,
    `${metadata.cardboardThicknessMm}mm`,
  ]);
  pdfDoc.setCreator('hphvision');
  pdfDoc.setProducer('hphvision pdf-lib renderer');

  const regularFont = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  for (const page of document.pages) {
    renderTemplatePage(pdfDoc, page, regularFont);
  }

  if (document.instructions.length > 0 && document.pages.length > 0) {
    const firstPage = document.pages[0];
    renderInstructionsPage(
      pdfDoc,
      {widthMm: firstPage.widthMm, heightMm: firstPage.heightMm},
      document.instructions,
      metadata,
      regularFont,
      boldFont,
    );
  }

  return pdfDoc.save();
};
