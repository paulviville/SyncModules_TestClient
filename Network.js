import TestPeers from "./TestPeers.js";
import LivePeers from "./LivePeers.js";

/**
 * Creates the network matching the test context mode.
 * @param {import( "./TestRunner.js" ).TestContext} context
 * @param {number} [n] - number of peers joined before the test starts
 * @returns {Promise<TestPeers|LivePeers>}
 */
export default function createNetwork ( context, n = 2 ) {
	if ( context.mode == LivePeers.mode ) {
		return LivePeers.create( n, { url: context.options.url } );
	}
	return TestPeers.create( n );
}

/**
 * Runs fn with a fresh network and always closes it.
 * @param {import( "./TestRunner.js" ).TestContext} context
 * @param {number} n
 * @param {( network: TestPeers|LivePeers ) => Promise<void>} fn
 */
export async function withNetwork ( context, n, fn ) {
	const network = await createNetwork( context, n );
	try {
		await fn( network );
	} finally {
		network.close( );
	}
}
