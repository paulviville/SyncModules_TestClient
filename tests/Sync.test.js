import Assert from "../Assert.js";
import { withNetwork } from "../Network.js";
import { scenarios, scenarioName, scenarioModuleUUID, runStep } from "../WireScenarios.js";

/**
 * End-to-end sync of every wire scenario, through the in-memory server or a live one:
 * peer0 makes the changes, peer1 must end with the same state, a peer joining afterwards too.
 */

function stateOf ( peer, UUID ) {
	const module = peer.registry.getModule( UUID );
	Assert.ok( module, `${ peer.name } has no module ${ UUID }` );
	return JSON.parse( JSON.stringify( module.getState( ) ) );
}

export default function ( { describe, it } ) {
	describe( "Sync", ( ) => {
		for ( const scenario of scenarios ) {
			const name = scenarioName( scenario );
			const UUID = scenarioModuleUUID( scenario );

			it( `${ name } reaches other peers and late joiners`, async ( context ) => {
				await withNetwork( context, 2, async ( network ) => {
					const [ peer0, peer1 ] = network.peers;

					for ( const extra of scenario.extraModules ?? [ ] ) {
						peer0.registry.addModule( extra.type, extra.UUID, true );
					}
					const module = peer0.registry.addModule( scenario.type, UUID, true );
					await network.flush( );

					for ( const step of scenario.steps ) {
						runStep( module, step, peer0.sent );
						await network.flush( );
					}

					const expected = stateOf( peer0, UUID );
					Assert.deepEqual( stateOf( peer1, UUID ), expected, "peer1 state" );

					const late = await network.addPeer( );
					await network.flush( );
					Assert.deepEqual( stateOf( late, UUID ), expected, "late joiner state" );
				} );
			} );
		}
	} );
}
