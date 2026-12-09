# Government report preparation

## Current implementation status

The `/admin/laporan` page is a frontend demonstration backed by the existing mock report store. It detects dense areas, shows a report map, prepares a fixed-format document, and uses the browser print dialog so an administrator can save it as PDF. It does not send email, push notifications, or submit documents to a government agency.

The project currently has no staff authentication or production database. The page must be protected by the planned staff login before production use.

## Initial density policy

The initial defaults are product assumptions and must be calibrated against real reporting data; they are not official government standards:

- At least 5 open reports.
- Reports received within the previous 30 days.
- Reports located within 250 metres of a candidate centre.
- At least 3 distinct physical sites, merging reports within 20 metres as one site for this check.
- At least 3 reports with moderate or severe damage.
- At least 2 reports with high danger level.
- Reports flagged for manual review are excluded.

A repaired report is excluded. The report itself retains all individual report IDs and coordinates, even when nearby reports are grouped as one physical site for threshold counting.

## Report contents

The generated document uses one fixed section order: general information, executive summary, damage map, report-by-report evidence, data analysis, recommended follow-up, and source/contact information. The data summary is currently deterministic and template-based; no generative-AI provider is connected yet. This avoids inventing facts while the repository has no LLM service or API key.

Reporter names are not available: citizen reports use anonymous device IDs. The report therefore labels the reporter as anonymous and does not expose device identifiers. Road names are shown when present; GPS latitude/longitude are the precise location data currently available. A reverse geocoder would be needed to reliably produce a complete street address.

## Email configuration

Set `NEXT_PUBLIC_CONTACT_EMAIL` to the official organization contact address. During the demo, an administrator can also set an email in the page; this is stored in that browser's local storage only. Do not treat that local value as an organization-wide setting.

## Production follow-up

1. Add staff authentication and admin-role authorization to `/admin/laporan`.
2. Move cluster detection to a scheduled backend job using PostGIS, and persist alert state to avoid repeating the same notification every refresh.
3. Send admin notifications through an approved email or in-app notification service.
4. Add a geocoder for street addresses and connect the official contact email through server-side configuration.
5. Connect an LLM only for narrative drafting. Supply it with verified structured data and require all numeric claims and coordinates to come from that data.
6. Store generated report snapshots and audit who generated, reviewed, and downloaded each report.
7. Require an administrator to review the document before external submission.
