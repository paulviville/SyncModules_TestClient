import Assert from "../Assert.js";
import ModulesRegistry from "../SyncModules/Core/ModulesRegistry.js";
import { scenarios, scenarioName, scenarioModuleUUID, recordScenario } from "../WireScenarios.js";

/**
 * Wire compatibility with the deployed server and clients.
 *
 * tests/fixtures/wire.json holds the payloads recorded from SyncModules before the refactor
 * ( see README, "Recording fixtures" ). Steps flagged "knownBug" were hand-corrected: the old
 * code sent a broken payload there, the fixture holds the intended one.
 *
 * - output: the current code must send the same commands, to the same modules, with data that
 *   contains the recorded data ( new keys allowed, e.g. label in states ).
 * - input: recorded payloads must be understood by the current code ( old peers keep sending them ).
 */

const FIXTURES_URL = new URL( "./fixtures/wire.json", import.meta.url );
let fixturesPromise;

function loadFixtures ( ) {
	fixturesPromise ??= fetch( FIXTURES_URL ).then( response => {
		if ( !response.ok ) {
			throw new Error( `cannot load ${ FIXTURES_URL }: ${ response.status }` );
		}
		return response.json( );
	} );
	return fixturesPromise;
}

async function getFixture ( scenario ) {
	const fixtures = await loadFixtures( );
	const fixture = fixtures[ scenarioName( scenario ) ];
	Assert.ok( fixture, `no fixture for ${ scenarioName( scenario ) }, record fixtures first` );
	return fixture;
}

/**
 * Fresh registry standing for an old-format peer, with the scenario extra modules.
 * @returns {{ registry: ModulesRegistry, outputs: Object[] }}
 */
function createReceiver ( scenario ) {
	const outputs = [ ];
	const registry = new ModulesRegistry( ( payload ) => outputs.push( payload ) );
	for ( const { type, UUID } of scenario.extraModules ?? [ ] ) {
		registry.addModule( type, UUID );
	}
	return { registry, outputs };
}

function replay ( registry, payloads ) {
	for ( const payload of payloads ) {
		const module = registry.getModule( payload.moduleUUID );
		Assert.ok( module, `replay: no module ${ payload.moduleUUID } for ${ payload.command }` );
		module.input( structuredClone( payload ) );
	}
}

function stepPayloads ( fixture, filter ) {
	return fixture.filter( filter ).flatMap( step => step.payloads );
}

function statePayload ( fixture ) {
	const [ payload ] = fixture.find( step => step.step == "state" ).payloads;
	return payload;
}

export default function ( { describe, it } ) {
	describe( "Wire compatibility", ( ) => {
		for ( const scenario of scenarios ) {
			const name = scenarioName( scenario );

			describe( name, ( ) => {
				it( "sends the recorded payloads", async ( ) => {
					const fixture = await getFixture( scenario );
					const recorded = recordScenario( scenario );

					Assert.deepEqual( recorded.map( step => step.step ), fixture.map( step => step.step ), "steps differ" );

					recorded.forEach( ( step, i ) => {
						const expected = fixture[ i ];
						Assert.ok( !step.error, `step "${ step.step }" threw ${ step.error }` );
						Assert.equal( step.payloads.length, expected.payloads.length, `step "${ step.step }": payload count` );

						step.payloads.forEach( ( payload, j ) => {
							const where = `step "${ step.step }" payload ${ j }`;
							Assert.equal( payload.command, expected.payloads[ j ].command, `${ where }: command` );
							Assert.equal( payload.moduleUUID, expected.payloads[ j ].moduleUUID, `${ where }: moduleUUID` );
							Assert.contains( payload.data, expected.payloads[ j ].data, `${ where }: data` );
						} );
					} );
				}, { modes: [ "memory" ] } );

				it( "applies recorded commands", async ( ) => {
					const fixture = await getFixture( scenario );
					const { registry } = createReceiver( scenario );

					replay( registry, stepPayloads( fixture, step => step.step != "state" && step.step != "remove" ) );

					const module = registry.getModule( scenarioModuleUUID( scenario ) );
					Assert.ok( module, "module not created by ADD_MODULE" );
					Assert.contains( JSON.parse( JSON.stringify( module.getState( ) ) ), statePayload( fixture ).data, "state after commands" );
				}, { modes: [ "memory" ] } );

				it( "applies recorded state ( late join )", async ( ) => {
					const fixture = await getFixture( scenario );
					const { registry } = createReceiver( scenario );

					replay( registry, stepPayloads( fixture, step => step.step == "add" || step.step == "state" ) );

					const module = registry.getModule( scenarioModuleUUID( scenario ) );
					Assert.contains( JSON.parse( JSON.stringify( module.getState( ) ) ), statePayload( fixture ).data, "state after SET_STATE" );
				}, { modes: [ "memory" ] } );

				it( "sends nothing back when applying recorded payloads", async ( ) => {
					const fixture = await getFixture( scenario );
					const { registry, outputs } = createReceiver( scenario );

					replay( registry, stepPayloads( fixture, step => step.step != "state" ) );

					const echoed = outputs.map( payload => payload.command ).filter( command => !( scenario.replies ?? [ ] ).includes( command ) );
					Assert.deepEqual( echoed, [ ], "receiver echoed commands" );
				}, { modes: [ "memory" ] } );
			} );
		}
	} );
}
