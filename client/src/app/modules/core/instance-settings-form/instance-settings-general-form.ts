import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { RANKING_PAST_WEEKS_ALL } from '../../../models/instance-settings';

export function createGeneralFormGroup(fb: FormBuilder): FormGroup {
  return fb.group({
    instanceName: [null, [Validators.required, Validators.maxLength(120)]],
    copyrightOwner: [null, [Validators.required, Validators.maxLength(120)]],
    mailGreeting: [null, [Validators.required, Validators.maxLength(120)]],
    gymMode: [null],
    landingPage: [null, [Validators.required]],
    landingPageSlug: [null],
    skippedHierarchicalLayers: [null],
    displayUserGrades: [null],
    displayUserRatings: [null],
    noClosedProjects: [null],
    suggestionsEnabled: [true],
    moderatorGameEnabled: [false],
    softGating: [false],
    faDefaultFormat: [null],
    defaultStartingPosition: [null, [Validators.required]],
    rankingPastWeeks: [RANKING_PAST_WEEKS_ALL],
    language: [null],
    timezone: [null, [Validators.required]],
  });
}
