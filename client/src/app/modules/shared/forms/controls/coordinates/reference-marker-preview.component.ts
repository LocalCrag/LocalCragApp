import { Component } from '@angular/core';

@Component({
  selector: 'lc-reference-marker-preview',
  templateUrl: './reference-marker-preview.component.html',
  styleUrl: './reference-marker-preview.component.scss',
})
export class ReferenceMarkerPreviewComponent {
  title = '';
  imageUrl: string | null = null;
}
