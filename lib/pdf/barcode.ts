/**
 * Code 128 barcodes for shipping labels.
 *
 * Generated with bwip-js rather than hand-rolled. Code 128 is not hard to encode, but a
 * barcode that is subtly wrong looks perfectly fine on screen and fails silently at a courier
 * sort centre, where nobody will be able to tell us why. A reference implementation is worth
 * the dependency.
 *
 * Rendered at a high scale and downscaled by the PDF: thermal printers are 203 dpi and a
 * barcode generated at display resolution comes out with ragged bar edges that scanners reject.
 */

import { toBuffer } from 'bwip-js/node';

export interface BarcodeOptions {
    /** Bar height in bwip-js millimetre-ish units. ~12 gives a 1.5cm bar on a 4x6 label. */
    height?: number;
    /** Module width multiplier. 4 is generously above the minimum for 203 dpi printers. */
    scale?: number;
}

/**
 * A Code 128 barcode as a PNG data URL, ready for @react-pdf's `<Image src>`.
 *
 * Throws when the text cannot be encoded — an AWB with a character outside Code 128's range
 * should surface loudly rather than produce a label with a blank space where the barcode goes.
 */
export async function code128DataUrl(text: string, options: BarcodeOptions = {}): Promise<string> {
    const value = text.trim();
    if (!value) throw new Error('Cannot generate a barcode for an empty value');

    const png = await toBuffer({
        bcid: 'code128',
        text: value,
        scale: options.scale ?? 4,
        height: options.height ?? 12,
        // The number is printed separately in a larger font than bwip-js would use, so that a
        // human reading it aloud over the phone is not squinting.
        includetext: false,
        backgroundcolor: 'FFFFFF',
        paddingwidth: 0,
        paddingheight: 0,
    });

    return `data:image/png;base64,${Buffer.from(png).toString('base64')}`;
}
