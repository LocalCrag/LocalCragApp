import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TopoImage } from '../../../models/topo-image';
import { SanitizeHtmlPipe } from '../../shared/pipes/sanitize-html.pipe';
import { TopoImageDetailsComponent } from './topo-image-details.component';

@Component({
  selector: 'lc-coordinates-button',
  template: '',
})
class CoordinatesButtonStub {}

function topoImage(partial: Partial<TopoImage>): TopoImage {
  return Object.assign(new TopoImage(), partial);
}

describe('TopoImageDetailsComponent', () => {
  let fixture: ComponentFixture<TopoImageDetailsComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TopoImageDetailsComponent],
    })
      .overrideComponent(TopoImageDetailsComponent, {
        set: { imports: [SanitizeHtmlPipe, CoordinatesButtonStub] },
      })
      .compileComponents();
    fixture = TestBed.createComponent(TopoImageDetailsComponent);
  });

  function text(): string {
    return fixture.nativeElement.textContent.replace(/\s+/g, ' ').trim();
  }

  it('shows the topo description by default', () => {
    fixture.componentInstance.topoImage = topoImage({
      title: 'Left side',
      description: '<p>Approach from the parking lot.</p>',
    });
    fixture.detectChanges();

    expect(text()).toContain('Left side');
    expect(text()).toContain('Approach from the parking lot.');
  });

  it('hides the topo title and description when the line page opts out', () => {
    fixture.componentInstance.topoImage = topoImage({
      title: 'Left side',
      description: '<p>Approach from the parking lot.</p>',
    });
    fixture.componentInstance.showTitleAndDescription = false;
    fixture.detectChanges();

    expect(text()).not.toContain('Left side');
    expect(text()).not.toContain('Approach from the parking lot.');
  });
});
