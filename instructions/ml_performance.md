# Failure prediction model performance

SmartMaintain currently uses a class-weighted logistic regression model to score the risk of a pump failure in the next **120 minutes**. The evidence comes from simulated bearing wear. On the held-out pumps, the model detected **7 of 10 failures** and the app's sensor rules detected **9 of 10**. For the six failures both methods detected, the model warned earlier in all six, with a median gain of **27.5 minutes**. These results support testing the model as an additional diagnostic signal on physical equipment.

## Prediction target and inputs

A prediction has an input time $t$ and a horizon $H$. A positive label means the simulator records a failure after $t$ and by $t + H$. For example, a 120-minute prediction issued from a reading at 10:00 covers a failure at 11:15. The same failure falls beyond a 60-minute prediction from 10:00.

Both experiments use **the previous hour of telemetry**. The input window contains 13 samples, one every five minutes from $t - 60$ minutes through $t$. The generator calculates three features per sensor.

| Sensor | Current | Mean over the hour | Change over the hour |
| --- | --- | --- | --- |
| Temperature | Latest temperature in degrees Celsius | Average of the 13 values | Latest minus oldest |
| Vibration | Latest vibration in mm/s | Average of the 13 values | Latest minus oldest |
| Power | Latest power in kW | Average of the 13 values | Latest minus oldest |

The nine features are the classifier inputs. Asset ID, timestamp, split assignment and failure records support grouping and scoring the experiment. Features are calculated from the readings available through the input time. The generator excludes windows at or after a failure and trims the end of failure-free runs to give every negative example a full forecast horizon of follow-up. [Feature definitions](../backend/app/services/failure_features.py) ? [Dataset generator](../simulator/generate_training_data.py)

## Training data and validation

The generator creates different pump baselines, changing load, sensor noise and a gradual rise in temperature and vibration before a simulated bearing failure. Healthy runs have three days of measurements. A run with simulated wear ends at its assigned failure time. The two experiments use separate seeds and their own training, validation and test pumps.

| Horizon | Seed | Train / validation / test pumps | Train / validation / test failures | Sensor readings | Labeled windows | Positive windows |
| --- | ---: | --- | --- | ---: | ---: | ---: |
| 60 min | 42 | 18 / 6 / 6 | 9 / 3 / 3 | 21,559 | 21,004 | 180 (0.86%) |
| 120 min | 43 | 60 / 20 / 20 | 30 / 10 / 10 | 71,468 | 69,018 | 1,200 (1.74%) |

A pump belongs to exactly one split. The scaler and classifier fit on `train`, the score threshold is selected on `validation`, and the saved threshold is applied to `test`. Consecutive windows overlap heavily and a single failure produces many positive windows. The number of independent failure events and pumps is more informative than the number of CSV rows. [Experiment runner](../ml/run_experiment.py) ? [Grouped validation guidance](https://scikit-learn.org/stable/modules/cross_validation.html#cross-validation-iterators-for-grouped-data)

### Model configuration

The experiment uses scikit-learn 1.8.0. `StandardScaler` learns a mean and scale for each feature from the training pumps. Logistic regression adds an intercept to a weighted sum of the standardized features and maps that sum to a score between zero and one.

| Setting | Value | Purpose |
| --- | --- | --- |
| Solver | `lbfgs` | Fits the logistic regression coefficients |
| Class weights | `balanced` | Increases the contribution of the rare positive windows |
| Regularization | `C=1.0`, `l1_ratio=0.0` | Applies L2 regularization |
| Maximum iterations | `1000` | Limits the solver iterations |
| Convergence tolerance | `0.0001` | Sets the solver tolerance |

The live 120-minute model has its largest positive standardized coefficients on current vibration (**1.78**), one-hour temperature change (**1.77**) and one-hour vibration change (**1.32**). A coefficient describes how the fitted score changes when that input changes and the other inputs are held fixed. Sensor features can move together, so read each coefficient in the context of the other inputs. A physical explanation of a failure also requires equipment evidence. [Logistic regression reference](https://scikit-learn.org/1.8/modules/generated/sklearn.linear_model.LogisticRegression.html)

The dashboard uses the output as a **risk score**. Interpreting a score of `0.99` as a 99% field probability requires calibration on equipment and conditions representative of the intended use. The fitted class weights and the simulator's event frequency affect what the score represents. [Probability calibration](https://scikit-learn.org/stable/modules/calibration.html)

## Evaluation method

The comparison replays both methods at the same five-minute timestamps on each test pump. The model flags a window when its score meets the chosen threshold. The baseline uses the app's existing sensor rules and flags a window when any sensor exceeds its warning limit. Those limits are **80 degrees Celsius**, **5 mm/s vibration** and **8 kW**. [Sensor rules](../backend/app/services/anomaly_detector.py)

- **Alarm episode.** One uninterrupted run of flagged windows for the same pump. The first flag starts the episode. A negative flag or a time gap ends the run.
- **Detected failure.** At least one episode starts within the forecast horizon before the failure, including the exact horizon boundary. An episode that starts too early keeps its original start even if it stays active into the forecast window.
- **False alarm.** An episode starts and no failure follows within that horizon. This includes an early alarm on a pump that fails later. Several separate qualifying episodes can refer to the same failure.
- **Warning time.** Minutes from the first qualifying episode start to the failure. The reported median uses failures detected by that method.
- **False alarms per monitored pump-day.** False episodes divided by the combined duration of eligible observation windows, expressed as 24-hour pump-days. Each evaluated window contributes five minutes.

The threshold search tries scores from 0.00 to 1.00 in steps of 0.01 and includes a setting that disables model alarms. The validation budget is at most **one false alarm per monitored pump-day on average**. Within the budget, the runner prioritizes more detected failures, then fewer false alarms, longer median warning time and a higher threshold. [Evaluation and threshold code](../ml/run_experiment.py)

| Horizon | Selected score threshold | Validation failures detected | Validation false alarms | False alarms per pump-day | Median warning time |
| --- | ---: | ---: | ---: | ---: | ---: |
| 60 min | 0.73 | 1 / 3 | 2 | 0.1433 | 10 min |
| 120 min | 0.98 | 8 / 10 | 19 | 0.4159 | 110 min |

## Held-out results

| Horizon | Method | Detected / total failures | Alarm episodes | False alarms | False alarms per pump-day | Median warning time |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 60 min | Logistic regression | 0 / 3 | 4 | 4 | 0.2713 | Unavailable |
| 60 min | Sensor rules | 3 / 3 | 6 | 0 | 0.0000 | 45 min |
| 120 min | Logistic regression | 7 / 10 | 31 | 16 | 0.3286 | 105 min |
| 120 min | Sensor rules | 9 / 10 | 47 | 19 | 0.3903 | 70 min |

The one-hour test covers six pumps and 14.743 monitored pump-days. Its four model alarms all started **85 to 120 minutes before** eventual simulated failures. Their starts fall outside the 60-minute target. This motivated a separate experiment that labels the next two hours and uses a fresh simulator seed.

The two-hour test covers 20 pumps and 48.684 monitored pump-days. The model has fewer false alarm episodes in that run and misses three failures. The rules miss one. The 105- and 70-minute medians describe the events each method detects. A paired calculation compares the same six events.

| Simulated pump ID | Model warning time | Rule warning time | Earlier with ML |
| --- | ---: | ---: | ---: |
| 90 | 105 min | 70 min | 35 min |
| 91 | 65 min | 45 min | 20 min |
| 92 | 80 min | 25 min | 55 min |
| 96 | 120 min | 105 min | 15 min |
| 97 | 120 min | 105 min | 15 min |
| 100 | 95 min | 20 min | 75 min |

The median paired gain is **27.5 minutes**. The model also detects pump 88 and the rules also detect pumps 81, 85 and 94. Each method's aggregate recall and its paired lead times answer different questions. Changes between the one-hour and two-hour runs include the target horizon, random seed, pump count and fitted coefficients.

## What the app displays

The backend loads the exported scaler and classifier parameters from `simulator/generated/live-model.json`. The Helios Dairy setup exports the two-hour model with a threshold of **0.98**. The artifact reproduced for this guide has the version prefix `599d3f0d4604`. Live scoring applies to pump and centrifugal pump asset types. For live inference, the API takes the latest reading and the last reading from each of the preceding 12 completed five-minute buckets. A missing bucket or a latest reading at least five minutes old produces an unavailable prediction state. The live sampling follows the training cadence approximately because measurement times can vary within a bucket. The forecast deadline is anchored to the latest input measurement. [Live prediction endpoint](../backend/app/api/failure_predictions.py) ? [Scoring and warning storage](../backend/app/services/prediction_warnings.py)

**ML Failure Prediction** refreshes the selected pump's score and forecast about every five seconds. The MQTT subscriber stores each elevated episode with its issue time, score, threshold, model version and forecast deadline. The version is derived from the exported model parameters. **ML Report** matches a warning to the outcome recorded on its linked work order. The displayed lead time starts at the persisted warning issue time and ends at the recorded failure time, provided that time falls inside the forecast. **Outcome not recorded** is an unresolved observation for evaluation. This report describes recorded warnings and their linked outcomes. Estimating recall in operation requires counting all confirmed failures, including those without a linked warning. [ML Report endpoint](../backend/app/api/ml_report.py)

The **Helios Dairy** live scenarios exercise this pipeline with deliberately compressed timing. They show how an operator can investigate a warning, create a work order and record the result. The benchmark tables above use the separate five-minute training datasets.

## What would increase confidence

The current evidence covers a single simulated failure mechanism and a small set of held-out failures. Real telemetry can include maintenance resets, different sensor placement, changing loads, missing readings and several failure mechanisms. A field evaluation should collect both normal operation and verified failures from representative pumps, including the time and cause of each failure and the period over which measurements were available.

Track detection rate, false alarm episodes per monitored pump-day, warning time on shared events and the percentage of operating time with a usable prediction. Evaluate model and rules on later periods or held-out machines, and report results by model version. A parallel trial with technician review can measure whether the lead time is actionable and whether the alarm burden fits the team's workflow. [NIST AI Risk Management Framework](https://airc.nist.gov/airmf-resources/airmf/5-sec-core/)

## Reproduce the reports

Run these PowerShell commands from the repository root with a Python 3.11+ virtual environment. The two output directories must be new.

```powershell
.\.venv\Scripts\python.exe -m pip install -r ml/requirements.txt

.\.venv\Scripts\python.exe simulator/generate_training_data.py --output-dir simulator/generated/reproduce-60m --assets 30 --seed 42 --horizon-minutes 60
.\.venv\Scripts\python.exe -m ml.run_experiment --data-dir simulator/generated/reproduce-60m --report simulator/generated/reproduce-60m/experiment.json

.\.venv\Scripts\python.exe simulator/generate_training_data.py --output-dir simulator/generated/reproduce-120m --assets 100 --seed 43 --horizon-minutes 120
.\.venv\Scripts\python.exe -m ml.run_experiment --data-dir simulator/generated/reproduce-120m --report simulator/generated/reproduce-120m/experiment.json --model-output simulator/generated/reproduce-120m/model.json
```

The JSON reports contain the split sizes, feature coefficients, validation threshold, test metrics and warning time by asset. For the configured live model location and demo commands, see the [Helios Dairy setup](../README.md#helios-dairy-live-demo). For the automated checks, see the [testing guide](testing.md).
