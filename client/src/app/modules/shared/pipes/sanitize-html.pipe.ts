import { Pipe, PipeTransform, inject } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { sanitizeRichText } from '../../../utility/rich-text-sanitizer';

/**
 * Renders stored editor HTML after reducing it to the editor's allowlist.
 *
 * Angular's own sanitizer would drop the styles, mention buttons and provider
 * frames that the allowlist keeps, so the cleaned result is marked as trusted.
 * Never mark the raw value as trusted.
 */
@Pipe({
  name: 'sanitizeHtml',
})
export class SanitizeHtmlPipe implements PipeTransform {
  private _sanitizer = inject(DomSanitizer);

  transform(value: string | null | undefined): SafeHtml {
    return this._sanitizer.bypassSecurityTrustHtml(sanitizeRichText(value));
  }
}
