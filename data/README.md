# Data directory

This folder is used for local source data and generated datasets. Raw and processed files are excluded from GitHub because they can be large and are regenerated for different service dates.

The processing stages are:

1. Raw timetable and GPS inputs.
2. Processed schedules and GPS-derived arrival estimates.
3. Weather-enriched, feature-engineered records used for model training and evaluation.

The target is delay in seconds. Arrival times are estimated by matching GPS observations to scheduled stops, so label quality depends on the matching process and GPS sampling rate.

Do not commit raw or processed datasets, database dumps, API tokens or personal credentials. Team members should follow the project setup instructions to create their own local data.
