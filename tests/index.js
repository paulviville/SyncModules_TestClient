/// Every test file, in run order. Add new files here.
import Core from "./Core.test.js";
import Modules from "./Modules.test.js";
import Listeners from "./Listeners.test.js";
import WireCompat from "./WireCompat.test.js";
import Sync from "./Sync.test.js";
import Server from "./Server.test.js";

export default [
	Core,
	Modules,
	Listeners,
	WireCompat,
	Sync,
	Server,
];
