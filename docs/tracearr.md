# Tracearr integration

Maintainerr can use Tracearr Public API v2 as a watch-history source alongside
Tautulli. Tracearr is optional; existing Tautulli rules and identifiers are not
changed or migrated.

## Compatibility and configuration

Tracearr 2.7.0 or newer is required. Tracearr 3.2.1 is supported.

1. In Tracearr, open Settings and create a Public API key.
2. In Maintainerr, open **Settings → Tracearr**.
3. Enter the Tracearr base URL without `/api/v2/public` and paste the key.
4. Select **Test & discover servers**.
5. Select the Plex or Jellyfin server Maintainerr manages, then save.

Maintainerr verifies the selection against recently added media before saving.
The key is stored in Maintainerr's existing settings database, is sent only as
a Bearer header to Tracearr, and is never returned by a settings API response.

Changing or removing Tracearr settings invalidates all Tracearr caches. A media
server switch clears the saved Tracearr server binding and requires it to be
verified again.

## Rule property parity

| Property | Tautulli | Tracearr | Notes |
| --- | --- | --- | --- |
| Viewed by user/list | Yes | Yes | Tracearr maps accounts through the selected server |
| Watched every episode | Yes | Yes | Traverses current episodes on the media server |
| Watched at least one episode | Yes | Yes | Show, season, or episode |
| Times viewed / total views | Yes | Yes | Completed views or configured percentage override |
| Watched episode count | Yes | Yes | Unique episode rating keys |
| Last view date | Yes | Yes | Completed views |
| Last play date | No in this fork | Yes | Includes partial playback |
| Newest episode view date | Yes | Yes | Completed views |
| Date added | Yes | No | Use the native media-server property |

The existing collection-level `tautulliWatchedPercentOverride` is intentionally
shared with Tracearr so parallel rules use the same completion threshold.

## Fail-closed behavior

Tracearr history is fetched once per rule execution (and once per **Test
Media** request) as a bounded, server-scoped cursor sweep rather than one
request per media item. Concurrent evaluations coalesce the fetch but retain
an execution-scoped snapshot. The snapshot is discarded when authentication,
timeouts, parsing, server verification, user mapping, cursor completion, record
limits, or cache generation checks fail. Items older than the earliest reliable
Tracearr history row are indeterminate even when some matching history exists;
one known play does not prove that historical counts or viewers are complete.
Snapshots containing plays that Tracearr could not associate with a rating key
are also treated as indeterminate.

An indeterminate Tracearr result quarantines that media item after all AND/OR
rule grouping. It therefore cannot survive through another matching rule,
negation, an empty watcher list, a zero count, or a default date. Existing
collection membership is preserved through an explicit indeterminate-ID set.
The collection is marked blocked until a later complete evaluation, and the
collection worker skips deletion, unmonitoring, and other destructive actions
while that marker is set. Indeterminate media that is not already present is
not added.

Before processing any due media in a Tracearr-dependent collection, the
collection worker performs one fresh execution of that collection's rule group
while holding the shared rules/collections lock. It then reloads both the
collection safety marker and due membership. This protects the interval between
the scheduled rule run and the deletion deadline: an outage, settings or server
binding change, restart, rule edit, or newly recorded playback cannot rely on a
previously cleared marker. Collections without Tracearr rules keep the existing
processing path, and collections with no due media do not trigger this extra
history request.

Tracearr can only establish coverage represented by its retained/imported
history. If history was imported with gaps or was pruned before Maintainerr
connected, Maintainerr cannot reconstruct those missing events; keep destructive
actions disabled until coverage has been independently verified.

## Safe comparison with Tautulli

1. Keep the existing Tautulli rule group active and unchanged.
2. Create a new manual/test collection with deletion disabled.
3. Clone the rule group and replace only its Tautulli properties with the
   corresponding Tracearr properties from the table above.
4. Run **Test Media** on representative watched, unwatched, partially watched,
   old, show, season, and episode items.
5. Run both groups on a schedule for at least one full maintenance interval and
   compare collection membership and rule statistics.
6. Investigate every difference before enabling removal actions. Keep the
   Tautulli group available until Tracearr history coverage predates all media
   that can enter a destructive rule.

## Rollback

Disable Tracearr-dependent rule groups first. Remove the integration from
**Settings → Tracearr**, then deploy the previous application version. The
database migrations are additive, so the nullable Tracearr settings and the
collection safety marker may be left in place safely. If a strict schema
rollback is required, back up the database, stop Maintainerr, and revert the
two Tracearr migrations in reverse order. The first revert removes only
`collection.ruleEvaluationBlocked`; the second removes only `tracearr_url`,
`tracearr_api_key`, and `tracearr_server_id`.

No production Compose, Checkmate, Infisical, media, collection, exclusion, or
existing Tautulli rule data is modified by this integration.
