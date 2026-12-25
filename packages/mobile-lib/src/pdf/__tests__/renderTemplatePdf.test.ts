import {describe, expect, it} from '@jest/globals';
import {PDFDocument} from 'pdf-lib';
import {
  fixtureLargeTemplateInput,
  fixtureLargeUSLetterTemplateInput,
  fixtureSmallTemplateInput,
  fixtureTemplateInput,
} from '../../fixtures';
import {generateTemplateDocument} from '../../template-generator';
import {mmToPdfPoints} from '../../validation';
import {renderTemplatePdf} from '../renderTemplatePdf';

const getValidDocument = (
  input: typeof fixtureTemplateInput,
  overrides?: Partial<(typeof fixtureTemplateInput)['options']>,
) => {
  const result = generateTemplateDocument(input.phone, {
    ...input.options,
    ...overrides,
  });
  expect(result.ok).toBe(true);
  if (!result.ok) {
    throw new Error('Expected a valid template document.');
  }
  return result.value;
};

describe('renderTemplatePdf', () => {
  it('creates a valid non-empty PDF', async () => {
    const doc = getValidDocument(fixtureTemplateInput);
    const bytes = await renderTemplatePdf(doc);

    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.length).toBeGreaterThan(0);
    expect(String.fromCharCode(...bytes.slice(0, 5))).toBe('%PDF-');

    const loaded = await PDFDocument.load(bytes);
    expect(loaded.getPageCount()).toBe(2);
  });

  it('uses accurate A4 dimensions', async () => {
    const doc = getValidDocument(fixtureTemplateInput, {pageSize: 'A4'});
    const bytes = await renderTemplatePdf(doc);
    const loaded = await PDFDocument.load(bytes);
    const size = loaded.getPage(0).getSize();

    expect(size.width).toBeCloseTo(mmToPdfPoints(210), 1);
    expect(size.height).toBeCloseTo(mmToPdfPoints(297), 1);
  });

  it('uses accurate US Letter dimensions', async () => {
    const doc = getValidDocument(fixtureLargeUSLetterTemplateInput);
    const bytes = await renderTemplatePdf(doc);
    const loaded = await PDFDocument.load(bytes);
    const size = loaded.getPage(0).getSize();

    expect(size.width).toBeCloseTo(mmToPdfPoints(215.9), 1);
    expect(size.height).toBeCloseTo(mmToPdfPoints(279.4), 1);
  });

  it('omits the instructions page when instructions are disabled', async () => {
    const doc = getValidDocument(fixtureTemplateInput, {
      includeAssemblyInstructions: false,
    });
    const bytes = await renderTemplatePdf(doc);
    const loaded = await PDFDocument.load(bytes);

    expect(loaded.getPageCount()).toBe(1);
  });

  it('embeds required template metadata', async () => {
    const doc = getValidDocument(fixtureTemplateInput);
    const bytes = await renderTemplatePdf(doc);
    const loaded = await PDFDocument.load(bytes);

    const {metadata} = doc;
    expect(loaded.getTitle()).toContain(metadata.generatedForModel);

    const subject = loaded.getSubject() ?? '';
    expect(subject).toContain(metadata.templateVersion);
    expect(subject).toContain(metadata.pageSize);
    expect(subject).toContain(String(metadata.eyeToScreenDistanceMm));
    expect(subject).toContain(String(metadata.cardboardThicknessMm));
  });

  it.each([
    ['small phone (A4)', fixtureSmallTemplateInput],
    ['medium phone (A4)', fixtureTemplateInput],
    ['large phone (A4)', fixtureLargeTemplateInput],
    ['large phone (LETTER)', fixtureLargeUSLetterTemplateInput],
  ])('renders %s without throwing', async (_name, input) => {
    const doc = getValidDocument(input);
    const bytes = await renderTemplatePdf(doc);
    const loaded = await PDFDocument.load(bytes);

    expect(loaded.getPageCount()).toBe(2);
  });
});
