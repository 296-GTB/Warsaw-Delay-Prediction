# Warsaw transit and urban atlas

This is a representative replay for December 2026. Scheduled times, interpolated motion and illustrative delays are distinct from live observations.

## Timetables

| Source | Snapshot and processing |
|---|---|
| [ZTM Warszawa](https://www.ztm.waw.pl/pliki-do-pobrania/dane-rozkladowe/) | [Direct archive](https://gtfs.ztm.waw.pl/last/), schedule_ZTM_2026.12.22_0_0709, valid 22–31 December 2026. 227,586 trip records, 289 bus lines, 28 tram lines and 5 SKM lines. Operators listed only in routes.txt do not create services. |
| [Metro Warszawskie](https://metro.waw.pl/strefa-pasazera/rozklad-jazdy/) | M1 and M2 station PDFs. 39 station entries including both sides of the interchange. The simulation applies the published travel offsets to an illustrative 17:00 start, reversing the sequence for the return. |
| [WKD](https://wkd.com.pl/rozklad-jazdy) and [Koleje Mazowieckie](https://www.mazowieckie.com.pl/pl/podstawowe-informacje/rozklad-jazdy-pociagow-km-wazny-w-dniach-13-xii-2026r-13-iii-2027r) | The compiler reads the regional tables, retains station sequences it can match in the region and picks a representative column. WKD has two service labels and KM has 25. Service exceptions, unmatched stops and outlying sections are omitted. The dataset is unsuitable for journey planning. |
| [WTP zone boundary stops](https://www.wtp.waw.pl/mapy-schematy/granice-stref-biletowych/) | ZTM does not include fare-zone IDs in this snapshot. The display approximates zones using PRG municipalities containing served platforms and matching boundary stop names near the inner boundary. Consult WTP before purchasing tickets. |

The browser contains 351 line labels, 2,087 route variants and 6,937 WTP platform IDs. Trips with the same line, direction, shape and platforms are grouped across dates. The sample favours departures close to 17:00. For 40 ZTM variants with unreliable alignment, stops are joined directly. Regional rail and metro use estimated paths through the BDOT10k track graph, with direct segments when needed. These are visual approximations. The dashboard does not claim to reconstruct actual vehicle operations or a complete dated departure board.

## Geography

- [GUGiK / PZGiK](https://www.geoportal.gov.pl/) supplies BDOT10k buildings, railways, carriageways, footpaths, vegetation, water and stations. The build processes 21 county archives. It contains 821,073 building records. Heights use floor counts or defaults. Decorative landmarks, road widths, street furniture and vehicles are modelled. PRG supplies municipal outlines.
- The 2025 GUGiK central survey, tree locations and orthophotos are local extracts retained from Okan's [Warszawa 3D](https://github.com/the0kan/warszawa-3d) project along with its renderer. The original project also credits [Warsaw Vibe Voxel](https://github.com/stared/warsaw-vibe-voxel) as inspiration. The build uses no remote repository checkout. Additional imagery, when enabled, is requested from the GUGiK orthophoto service.
- Regional elevation is smoothed from [Copernicus DEM GLO-30](https://registry.opendata.aws/copernicus-dem/). The surface is for visualisation. © DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018 provided under COPERNICUS by the European Union and ESA. All rights reserved.

Retain the source notices and check each publisher's redistribution conditions before publishing a copy. The local package includes compiled assets. It does not grant rights to the original project code or to third-party material.
