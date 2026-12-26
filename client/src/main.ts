import { enableProdMode } from '@angular/core';

import { environment } from './environments/environment';

import { Chart } from 'chart.js';
import ChartDataLabels from 'chartjs-plugin-datalabels';
import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/modules/core/app.config';
import { CoreComponent } from './app/modules/core/core.component';
import { captureOneTimeTokenFromLocation } from './app/utility/one-time-token-url';

if (environment.production) {
  enableProdMode();
}

// Before bootstrap: Sentry and Matomo start in an app initializer and read the address then.
captureOneTimeTokenFromLocation();

bootstrapApplication(CoreComponent, appConfig).catch((err) =>
  console.error(err),
);

Chart.register(ChartDataLabels);
