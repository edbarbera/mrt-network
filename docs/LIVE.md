# Live data sources

Checked 25 December 2026. "Tested" means a request was made from this machine. No LTA AccountKey was available, so LTA response shapes come from the official guide, not from live calls.

## Summary

| Need | Source | Key | Refresh |
|---|---|---|---|
| Disruptions | LTA `TrainServiceAlerts` | yes | ad hoc |
| Station crowding, now | LTA `PCDRealTime` | yes | 10 min |
| Station crowding, today | LTA `PCDForecast` | yes | 24 h, in 30-min slots |
| Lifts out of service | LTA `v2/FacilitiesMaintenance` | yes | ad hoc |
| Planned timetable | LTA `GTFSScheduleTrain` | yes | ad hoc |
| Changes to trips in a disruption | LTA `GTFSRealtimeTrainTripUpdates` | yes | ad hoc |
| Weather, air, heat, lightning | data.gov.sg v2 | optional | 1 min to 1 h |
| Live train arrivals in normal service | none published | | |

## LTA DataMall

- Guide: [API User Guide v6.11, 30 Oct 2026](https://datamall.lta.gov.sg/content/dam/datamall/datasets/LTA_DataMall_API_User_Guide.pdf). The URL stays the same between versions.
- Get a key: <https://datamall.lta.gov.sg/content/datamall/en/request-for-api.html>
- Base: `https://datamall2.mytransport.sg/ltaodataservice/`
- Headers: `AccountKey: <key>`, `accept: application/json`. GET only. Keep the key on the server. Tested: `TrainServiceAlerts` without a key returns 404, not 401, so treat a 404 as a possible key problem.
- Paging: 500 records per call, then `?$skip=500`.
- Ignore any attribute the guide does not list; the guide says so.

### TrainServiceAlerts
`GET /TrainServiceAlerts`, no parameters, updated ad hoc.

| Field | Meaning |
|---|---|
| `Status` | `1` normal or minor delay, `2` disrupted or major delay |
| `Line` | `EWL` (includes Changi), `NSL`, `NEL`, `CCL`, `DTL`, `TEL`, `BPL`, `STL` (Sengkang), `PTL` (Punggol) |
| `Direction` | `Both`, or a station name |
| `Stations` | affected codes, comma-separated: `NE1,NE3,NE4` |
| `FreePublicBus` | codes with free buses, or `Free bus service island wide` |
| `FreeMRTShuttle` | codes with shuttles; `\|` joins interchange codes, `;` separates areas |
| `MRTShuttleDirection` | `Both`, or a station name |
| `Message` | `Content`, `CreatedDate` |

Each affected line is a separate cluster. A minor delay can appear as a message while `Status` stays `1`, so show messages as well as status.

### PCDRealTime
`GET /PCDRealTime?TrainLine=EWL`, every 10 minutes. `TrainLine` is required: one call per line.
Codes: `CCL CEL CGL DTL EWL NEL NSL BPL SLRT PLRT TEL`. These differ from the alert codes.
Fields: `Station` (`EW13`), `StartTime`, `EndTime` (ISO, +08:00), `CrowdLevel` (`l`, `m`, `h`, `NA`).
The app asks for 10 lines and skips `CEL`. Seen with a real key on 26 December 2026: `CEL` still answers, but only with readings from
11 July 2026, the day before it joined `CCL`; and stations that are not open (Mount Pleasant, Marina South, Founders' Memorial, and
the three opening that day) are reported as `h`, so the app leaves out any station until it opens.

### PCDForecast
`GET /PCDForecast?TrainLine=NSL`, every 24 hours. Same line codes.
Fields: `Date`, `Station`, `Start` (30-minute slots), `CrowdLevel`.

### FacilitiesMaintenance
`GET /v2/FacilitiesMaintenance`, ad hoc. Lifts only.
Fields: `Line`, `StationCode`, `StationName`, `LiftID` (optional), `LiftDesc` (`Exit B Street level - Concourse`).

### GTFS for trains (added 3 August 2026)
Each call returns `Link`, a file URL that expires after 15 minutes.

| Path | File |
|---|---|
| `/GTFSScheduleTrain` | ZIP: `agency routes trips stops stop_times calendar calendar_dates` |
| `/GTFSRealTimeTrainServiceAlerts` | GTFS-Realtime protobuf: service alerts |
| `/GTFSRealtimeTrainTripUpdates` | GTFS-Realtime protobuf: delays and cancellations **during disruptions** |

The capitalisation of `RealTime` and `Realtime` differs between the two paths in the guide. Copy it exactly.

`GTFSScheduleTrain` is the timetable the app runs on, packed by `scripts/build-timetable.mjs`. Seen on 26 December 2026: the answer is `value[0].link`, a 4.7 MB ZIP dated 23 December with about 25,000 trips. Things to know:
- Holiday weeks bend the day flags in `calendar.txt`, so the script goes by the service name (`WD`, `WE`, `PH`).
- Nights with special hours appear as services valid for one date (`..._XMAS_EVE`), and only shortly before. New Year's Eve was not in it yet.
- Circle Line trains are cut into laps that share a `block_id`. The app joins them again.
- Compared with the times on LTA's station pages: East West Line last trains agree within a minute at all 192 checks, and Thomson-East Coast at all 507 that could be compared. Bukit Panjang LRT differs most: its last trains are about 50 minutes earlier in the file than on the pages.

### Real-time train arrivals
There is no such API. In January 2026 the Ministry of Transport [said](https://www.mot.gov.sg/news-resources/newsroom/proposal-to-publish-real-time-train-arrival-data-on-lta-datamall/) LTA does not provide the data online because trains are frequent. The later trip-update feed covers disruptions only. Moving trains on the map must be labelled as simulated or timetable-based.

### Passenger volume
`GET /PV/Train?Date=YYYYMM` and `GET /PV/ODTrain?Date=YYYYMM`. The previous month is ready by the 10th; the last three months are available. Each returns `Link` (ZIP, expires after 15 minutes).
- `PV/Train` CSV: `YEAR_MONTH, DAY_TYPE, TIME_PER_HOUR, PT_TYPE, PT_CODE, TOTAL_TAP_IN_VOLUME, TOTAL_TAP_OUT_VOLUME`, for example `2018-05, WEEKDAY, 15, TRAIN, EW14-NS26, 56019, 37614`
- `PV/ODTrain` CSV: `YEAR_MONTH, DAY_TYPE, TIME_PER_HOUR, PT_TYPE, ORIGIN_PT_CODE, DESTINATION_PT_CODE, TOTAL_TRIPS`, for example `2018-05, WEEKDAY, 17, TRAIN, CC28, CC1-NE6-NS24, 111`

Interchanges use joined codes.

### Optional
- `/Taxi-Availability`: `Latitude`, `Longitude`, every minute. Paged.
- `/v3/BicycleParking?Lat=&Long=&Dist=0.5`: `Description`, `Latitude`, `Longitude`, `RackType`, `RackCount`, `ShelterIndicator`, `SharedBicycleParking`, `Type`. Monthly.

### Terms
[API terms](https://datamall.lta.gov.sg/content/datamall/en/api-terms-of-service.html) and the [Singapore Open Data Licence](https://datamall.lta.gov.sg/content/datamall/en/SingaporeOpenDataLicence.html):
- Commercial use allowed. Up to 10 million calls a day.
- A visible credit is required: "Contains information from {dataset} accessed on {date} from LTA DataMall which is made available under the terms of the Singapore Open Data Licence version 1.0", with a link to the licence.
- Do not imply official status. Hold back data with an effective date until that date.

## data.gov.sg weather, v2

Base `https://api-open.data.gov.sg/v2/real-time/api/`. All ten endpoints were tested without a key and returned 200. The first eight in the table below send `access-control-allow-origin: *`; headers were not checked for the two `weather` calls.

### Limits
[Calls per 10 seconds](https://guide.data.gov.sg/developer-guide/api-overview/api-rate-limits): 6 without a key, 12 with a development key, 30 with a production key. In testing, the fifth simultaneous keyless call returned 429. Fetch on the server in groups of 4 or fewer, wait at least 10 seconds between groups, cache, and serve the last good value on a 429.

```json
{"code":24,"name":"TOO_MANY_REQUESTS","data":null,"errorMsg":"Rate limit exceeded. Please try again in 10 seconds ..."}
```

### Refresh
"Stated" is from the dataset page. "Seen" is inferred from one response.

| Endpoint | Refresh |
|---|---|
| `air-temperature` | 5 min stated; readings are 1-minute values |
| `relative-humidity` | seen: 1-minute readings |
| `rainfall` | 5 min stated |
| `psi`, `pm25` | seen: hourly |
| `uv` | seen: hourly, 7 am to 7 pm. Overnight it returns the previous day |
| `two-hr-forecast` | 30 min stated |
| `twenty-four-hr-forecast` | not established; read `updatedTimestamp` |
| `weather?api=wbgt` | 15 min stated |
| `weather?api=lightning` | not established; response was 2 minutes behind the observation |

### Example payloads
Real responses from 25 December 2026, with arrays cut to one item.

`air-temperature`: 18 stations. Join `readings[0].data[].stationId` to `stations[].id`.
```json
{"code":0,"data":{"stations":[{"id":"S109","deviceId":"S109","name":"Ang Mo Kio Avenue 5","location":{"latitude":1.3793,"longitude":103.85}}],"readings":[{"timestamp":"2026-12-25T06:48:00+08:00","data":[{"stationId":"S109","value":26.9}]}],"readingType":"DBT 1M F","readingUnit":"deg C"},"errorMsg":""}
```
`relative-humidity`: same shape, 18 stations.
```json
{"code":0,"data":{"stations":["..."],"readings":[{"timestamp":"2026-12-25T06:49:00+08:00","data":[{"stationId":"S109","value":93.8}]}],"readingType":"RH 1M F","readingUnit":"percentage"},"errorMsg":""}
```
`rainfall`: same shape, 92 stations. The value is the 5-minute total.
```json
{"code":0,"data":{"stations":["..."],"readings":[{"timestamp":"2026-12-25T06:45:00+08:00","data":[{"stationId":"S218","value":0}]}],"readingType":"TB1 Rainfall 5 Minute Total F","readingUnit":"mm"},"errorMsg":""}
```
`psi`: five regions. Other `readings` keys cover PM10, SO2, CO, O3, NO2 and sub-indices.
```json
{"code":0,"data":{"regionMetadata":[{"name":"north","labelLocation":{"latitude":1.41803,"longitude":103.82}}],"items":[{"date":"2026-12-25","updatedTimestamp":"2026-12-25T06:45:33+08:00","timestamp":"2026-12-25T06:00:00+08:00","readings":{"psi_twenty_four_hourly":{"north":35,"south":39,"west":30,"east":43,"central":41}}}]},"errorMsg":""}
```
`pm25`
```json
{"code":0,"data":{"regionMetadata":["..."],"items":[{"date":"2026-12-25","updatedTimestamp":"2026-12-25T06:45:33+08:00","timestamp":"2026-12-25T06:00:00+08:00","readings":{"pm25_one_hourly":{"north":9,"south":8,"west":7,"east":21,"central":7}}}]},"errorMsg":""}
```
`uv`: `index` lists the hours of the day, newest first. One island-wide value.
```json
{"code":0,"data":{"records":[{"date":"2026-12-24","updatedTimestamp":"2026-12-24T19:11:07+08:00","timestamp":"2026-12-24T19:00:00+08:00","index":[{"hour":"2026-12-24T19:00:00+08:00","value":0}]}]},"errorMsg":""}
```
`two-hr-forecast`: 47 named areas with coordinates, so it can be matched to stations. Keys are snake_case here.
```json
{"code":0,"data":{"area_metadata":[{"name":"Ang Mo Kio","label_location":{"latitude":1.375,"longitude":103.839}}],"items":[{"update_timestamp":"2026-12-25T06:36:56+08:00","timestamp":"2026-12-25T06:30:00+08:00","valid_period":{"start":"2026-12-25T06:30:00+08:00","end":"2026-12-25T08:30:00+08:00","text":"6.30 am to 8.30 am"},"forecasts":[{"area":"Ang Mo Kio","forecast":"Partly Cloudy (Day)"}]}]},"errorMsg":""}
```
`twenty-four-hr-forecast`
```json
{"code":0,"data":{"records":[{"date":"2026-12-25","timestamp":"2026-12-25T05:31:00+08:00","updatedTimestamp":"2026-12-25T05:41:06+08:00","general":{"validPeriod":{"start":"2026-12-25T06:00:00+08:00","end":"2026-12-26T06:00:00+08:00","text":"6 AM 25 Dec to 6 AM 26 Dec"},"temperature":{"high":33,"low":24,"unit":"Degrees Celsius"},"relativeHumidity":{"high":95,"low":60,"unit":"Percentage"},"wind":{"direction":"NE","speed":{"low":10,"high":20}},"forecast":{"code":"TL","text":"Thundery Showers"}},"periods":[{"timePeriod":{"text":"6 am to Midday 25 Dec","start":"2026-12-25T06:00:00+08:00","end":"2026-12-25T12:00:00+08:00"},"regions":{"east":{"code":"PC","text":"Partly Cloudy (Day)"}}}]}]},"errorMsg":""}
```
`weather?api=wbgt`: 29 stations. Numbers arrive as strings.
```json
{"code":0,"data":{"records":[{"datetime":"2026-12-25T06:30:00+08:00","item":{"type":"observation","isStationData":true,"readings":[{"station":{"id":"S124","name":"Upper Changi Road North","townCenter":"Changi Meteorological Station"},"location":{"latitude":"1.36777","longitude":"103.982262"},"wbgt":"26.0","heatStress":"Low"}]},"updatedTimestamp":"2026-12-25T06:40:03+08:00"}]},"errorMsg":""}
```
`weather?api=lightning`: `readings` is empty when there are no strikes. The shape of a strike was not observed.
```json
{"code":0,"data":{"records":[{"datetime":"2026-12-25T06:52:00+08:00","item":{"type":"observation","isStationData":false,"readings":[]},"updatedTimestamp":"2026-12-25T06:54:03+08:00"}]},"errorMsg":""}
```

## MRT disruption status without a key

No keyless source with clear permission was found. Use `TrainServiceAlerts` with a free key, and link people to the official page.

| Source | Usable? |
|---|---|
| [mytransport.sg/trainstatus](https://www.mytransport.sg/trainstatus) | Link only. The page loads its status from an internal LTA endpoint. [LTA's site terms](https://www.lta.gov.sg/content/ltagov/en/terms-of-use.html) bar republishing without written permission |
| SMRT journey site | No. Its data service returned 403, "missing authorization header" |
| [SMRT website](https://www.smrt.com.sg/terms-of-use/) | No. Terms bar reuse, caching, framing and even links without written consent |
| SBS Transit website | Terms page could not be read. Treat as link only |
| LTA RSS | None found; two likely addresses returned 404 |

## Licence of train times

Train times, running times and frequencies come from `GTFSScheduleTrain` under the Singapore Open Data Licence, with the credit on `/sg/about`. Until 26 December 2026 they were read from LTA and SBS Transit web pages; none of that is used any more.
