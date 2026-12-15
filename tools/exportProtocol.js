import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ModulesRegistry from "../SyncModules/Core/ModulesRegistry.js";
import { scenarios, scenarioName, recordProtocol, REGISTRY_UUID, fixedUUID } from "../WireScenarios.js";

/**
 * Exports the wire scenarios as language neutral fixtures in <workspace>/Protocol/fixtures/modules.
 * The JS tests keep using tests/fixtures/wire.json: this script never writes it.
 *
 * Usage ( from JS/SyncModules_TestClient ):
 *   node tools/exportProtocol.js           writes the fixtures, then checks them
 *   node tools/exportProtocol.js --check   only checks the fixtures on disk against wire.json and a new recording
 */

export const FORMAT_VERSION = 1;

const HERE = path.dirname( fileURLToPath( import.meta.url ) );
const WIRE = path.join( HERE, "..", "tests", "fixtures", "wire.json" );
const OUT = path.join( HERE, "..", "..", "..", "Protocol", "fixtures", "modules" );
const INDEX = path.join( OUT, "..", "index.json" );
const MALFORMED = path.join( OUT, "..", "malformed.json" );

const TARGET_UUID = fixedUUID( 990 );

/** Inputs a receiver must ignore: no throw, nothing sent, state unchanged */
const MALFORMED_CASES = [
	{ name: "ADD_MODULE of an unknown type", moduleUUID: REGISTRY_UUID, command: "ADD_MODULE", data: { type: "NotAModule", UUID: fixedUUID( 991 ) } },
	{ name: "REMOVE_MODULE of an unknown module", moduleUUID: REGISTRY_UUID, command: "REMOVE_MODULE", data: { UUID: fixedUUID( 992 ) } },
	{ name: "unknown registry command", moduleUUID: REGISTRY_UUID, command: "NOT_A_COMMAND", data: { } },
	{ name: "unknown module command", moduleUUID: TARGET_UUID, command: "NOT_A_COMMAND", data: { } },
	{ name: "known command without data", moduleUUID: TARGET_UUID, command: "UPDATE_VALUE" },
	{ name: "empty SET_STATE", moduleUUID: TARGET_UUID, command: "SET_STATE", data: { } },
	{ name: "ADD_TAG without data", moduleUUID: TARGET_UUID, command: "ADD_TAG" },
	{ name: "ADD_TAG with a number", moduleUUID: TARGET_UUID, command: "ADD_TAG", data: { tag: 5 } },
];

/**
 * Applies each malformed input to a registry holding one ScalarModule and records the outcome.
 * @returns {Object} malformed.json content
 */
function recordMalformed ( ) {
	const log = console.log, warn = console.warn, error = console.error;
	console.log = console.warn = console.error = ( ) => { };
	try {
		const cases = MALFORMED_CASES.map( ( { name, ...payload } ) => {
			const sends = [ ];
			const registry = new ModulesRegistry( ( sent ) => sends.push( sent ) );
			registry.addModule( "ScalarModule", TARGET_UUID );
			let threw = false;
			try {
				registry.getModule( payload.moduleUUID ).input( { ...payload, timestamp: 0 } );
			} catch {
				threw = true;
			}
			return { name, payload, threw, sends: sends.length, modules: registry.getModule( fixedUUID( 991 ) ) ? 2 : 1, state: JSON.parse( JSON.stringify( registry.getModule( TARGET_UUID ).getState( ) ) ) };
		} );
		return { formatVersion: FORMAT_VERSION, setup: { modules: [ { type: "ScalarModule", UUID: TARGET_UUID } ] }, cases };
	} finally {
		console.log = log;
		console.warn = warn;
		console.error = error;
	}
}

/**
 * File name of a scenario fixture.
 * @param {string} name - scenario name
 * @returns {string}
 */
function fileName ( name ) {
	return `${ name.replace( /\s+/g, "_" ) }.json`;
}

/**
 * True if actual holds every key of expected, recursively ( arrays: same length ). Same rule as Assert.contains.
 * @param {*} actual
 * @param {*} expected
 * @returns {boolean}
 */
function contains ( actual, expected ) {
	if ( Array.isArray( expected ) ) {
		return Array.isArray( actual ) && actual.length == expected.length && expected.every( ( item, i ) => contains( actual[ i ], item ) );
	}
	if ( expected !== null && typeof expected == "object" ) {
		return actual !== null && typeof actual == "object" && Object.keys( expected ).every( key => contains( actual[ key ], expected[ key ] ) );
	}
	return actual === expected;
}

/**
 * Payload lists of a protocol fixture, in the wire.json step order.
 * @param {Object} fixture
 * @returns {Array<{ step: string, payloads: Object[] }>}
 */
function wireSteps ( fixture ) {
	return [
		{ step: "add", payloads: fixture.add.payloads },
		...fixture.steps.map( ( { name, payloads } ) => ( { step: name, payloads } ) ),
		{ step: "state", payloads: fixture.state.payloads },
		{ step: "remove", payloads: fixture.remove.payloads },
	];
}

/**
 * Compares a protocol fixture with its wire.json entry ( command, moduleUUID, data contains ).
 * @param {Object} fixture
 * @param {Object[]} wire
 * @returns {string[]} differences
 */
function compare ( fixture, wire ) {
	const errors = [ ];
	const steps = wireSteps( fixture );
	if ( JSON.stringify( steps.map( s => s.step ) ) != JSON.stringify( wire.map( s => s.step ) ) ) {
		return [ `${ fixture.name }: steps differ` ];
	}
	steps.forEach( ( { step, payloads }, i ) => {
		const expected = wire[ i ].payloads;
		if ( payloads.length != expected.length ) {
			errors.push( `${ fixture.name } "${ step }": ${ payloads.length } payloads, wire.json has ${ expected.length }` );
			return;
		}
		payloads.forEach( ( payload, j ) => {
			const ok = payload.command == expected[ j ].command && payload.moduleUUID == expected[ j ].moduleUUID
				&& contains( payload.data, expected[ j ].data );
			if ( !ok ) {
				errors.push( `${ fixture.name } "${ step }" payload ${ j } differs from wire.json` );
			}
		} );
	} );
	return errors;
}

/**
 * Writes every fixture and the index.
 */
function exportAll ( ) {
	fs.mkdirSync( OUT, { recursive: true } );
	const files = [ ];
	for ( const scenario of scenarios ) {
		const fixture = { formatVersion: FORMAT_VERSION, ...recordProtocol( scenario ) };
		const file = fileName( scenarioName( scenario ) );
		fs.writeFileSync( path.join( OUT, file ), JSON.stringify( fixture, null, "\t" ) + "\n" );
		files.push( { name: fixture.name, type: fixture.type, file: `modules/${ file }` } );
	}
	fs.writeFileSync( MALFORMED, JSON.stringify( recordMalformed( ), null, "\t" ) + "\n" );
	const server = fs.readdirSync( path.join( OUT, "..", "server" ) ).filter( file => file.endsWith( ".json" ) ).map( file => `server/${ file }` );
	fs.writeFileSync( INDEX, JSON.stringify( { formatVersion: FORMAT_VERSION, modules: files, server, malformed: "malformed.json" }, null, "\t" ) + "\n" );
	console.log( `exported ${ files.length } fixtures to ${ OUT }` );
}

/**
 * Checks the fixtures on disk: they match wire.json, and a new recording gives the same files.
 * @returns {number} error count
 */
function check ( ) {
	const wire = JSON.parse( fs.readFileSync( WIRE, "utf8" ) );
	const errors = [ ];
	for ( const scenario of scenarios ) {
		const name = scenarioName( scenario );
		const file = path.join( OUT, fileName( name ) );
		if ( !fs.existsSync( file ) ) {
			errors.push( `${ name }: missing ${ file }` );
			continue;
		}
		const fixture = JSON.parse( fs.readFileSync( file, "utf8" ) );
		if ( !wire[ name ] ) {
			errors.push( `${ name }: not in wire.json` );
		}
		else {
			errors.push( ...compare( fixture, wire[ name ] ) );
		}
		/// payload and state tokens are stable, so a new recording must give the same file
		const fresh = { formatVersion: FORMAT_VERSION, ...recordProtocol( scenario ) };
		if ( JSON.stringify( fresh ) != JSON.stringify( fixture ) ) {
			errors.push( `${ name }: fixture on disk differs from a new recording, export again` );
		}
	}
	if ( !fs.existsSync( MALFORMED ) || fs.readFileSync( MALFORMED, "utf8" ) != JSON.stringify( recordMalformed( ), null, "\t" ) + "\n" ) {
		errors.push( "malformed.json differs from a new recording, export again" );
	}
	for ( const error of errors ) {
		console.error( error );
	}
	console.log( `checked ${ scenarios.length } fixtures: ${ errors.length } errors` );
	return errors.length;
}

if ( !process.argv.includes( "--check" ) ) {
	exportAll( );
}
process.exitCode = check( ) ? 1 : 0;
