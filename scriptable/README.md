# Ambara Departure Board for iPhone

1. Install Scriptable and create a script named **Ambara Departure Board**.
   Paste the contents of `Ambara Departure Board.js` into the editor.
2. Run the script and choose **Preview sample data** to check a small, medium,
   or large layout. Sample data stays in the preview.
3. After the feed is available, choose **Configure live feed**. Enter Ambara's
   HTTPS origin and the dedicated widget token. For a protected preview, enter
   its deployment access key as well. The script stores these values in
   Scriptable's Keychain.
4. Add a Scriptable widget to the Home Screen, edit it, and select **Ambara
   Departure Board** as the script. Small displays one departure, medium two,
   and large up to five.

Flight times display in the origin's local time. SCH denotes a listed schedule
and DEP denotes a carrier-reported actual cargo departure time. If a schedule or
its time zone is unknown, the countdown displays TBD. The sync footer is the
last successful carrier check and is displayed in the phone's time zone.
The widget requests a refresh after 15 minutes. iOS chooses the actual refresh
time. If the feed is temporarily unavailable, the widget marks recently cached
data Offline.

## Server setup

On Ambara staging, apply migrations 022 and 023 using the existing migration
runner and configure the airline tracking worker documented in
`scripts/airline-tracking/README.md`. Set `AMBARA_WIDGET_TOKEN` to a dedicated
random secret of at least 32 characters in Ambara's server environment.
Deploy the existing application to make `GET /api/internal/departure-board`
available. The endpoint reads from Ambara's existing database binding and
accepts the widget token in an Authorization bearer header. It returns only
departure board fields. A preview can set `AMBARA_WIDGET_MAWB` to show one
staging waybill. The token grants access to the shared operations board
and should only be distributed to staff authorized to view it.

The feed uses the shipment's recorded origin and destination. A shipment with
a flight number and no verified date can appear as Date TBD. Countdown conversion covers CGK, DPS,
KUL, CMB, DEL, DOH and BGW. Other origins can show the carrier's local time
without converting it into a countdown.
