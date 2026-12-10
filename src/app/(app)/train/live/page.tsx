import { LiveFromPhone } from "./live-from-phone";

/**
 * The workout screen drawn entirely from this phone. Opens with no signal: the app sends you here
 * when the server can't be reached, and after starting a workout on the phone.
 */
export default function LivePage() {
  return <LiveFromPhone />;
}
