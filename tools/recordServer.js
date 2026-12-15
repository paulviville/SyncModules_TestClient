import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ModulesRegistry from "../SyncModules/Core/ModulesRegistry.js";
import { REGISTRY_UUID, fixedUUID } from "../WireScenarios.js";

/**
 * Records the server protocol as language neutral transcripts in <workspace>/Protocol/fixtures/server.
 * Each flow is a list of client actions; after each action the recorder waits until the server is quiet and
 * stores what every client received. Needs a running server, never the one on port 3000:
 *
 *   node ./index.js port=3002                                  ( in JS/SyncModules_Server )
 *   node tools/recordServer.js [url=ws://localhost:3002]       writes the transcripts, then records again and compares
 *   node tools/recordServer.js --check [url=...]               only compares a new recording with the files on disk
 */

export const FORMAT_VERSION = 1;

const SYSTEM = "SYSTEM";
const MODULE = "MODULE";
const QUIET = 150;

const HERE = path.dirname( fileURLToPath( import.meta.url ) );
const OUT = path.join( HERE, "..", "..", "..", "Protocol", "fixtures", "server" );
const URL_ARG = process.argv.find( arg => arg.startsWith( "url=" ) );
const URL = URL_ARG ? URL_ARG.slice( 4 ) : "ws://localhost:3002";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function wait ( ms ) {
	return new Promise( resolve => setTimeout( resolve, ms ) );
}

/**
 * One recorded connection.
 */
class Client {
	/** @type {string} */
	name;
	/** @type {string} */
	UUID = crypto.randomUUID( );
	/** @type {Object[]} messages not yet stored in a step */
	inbox = [ ];
	/** @type {number|undefined} close code, once closed */
	closeCode;
	#socket;

	/**
	 * @param {string} name - transcript name ( "a", "b", ... )
	 */
	constructor ( name ) {
		this.name = name;
	}

	/**
	 * Opens the socket and sends the identification text.
	 * @param {string} identification
	 * @returns {Promise<void>}
	 */
	connect ( identification ) {
		return new Promise( ( resolve, reject ) => {
			this.#socket = new WebSocket( URL );
			this.#socket.onopen = ( ) => {
				this.#socket.send( identification );
				resolve( );
			};
			this.#socket.onerror = ( ) => reject( new Error( `recordServer: cannot connect to ${ URL }` ) );
			this.#socket.onmessage = ( event ) => this.inbox.push( JSON.parse( event.data ) );
			this.#socket.onclose = ( event ) => this.closeCode = event.code;
		} );
	}

	/** @param {string} text */
	send ( text ) {
		this.#socket.send( text );
	}

	close ( ) {
		this.#socket.close( );
	}
}

/**
 * Replaces client UUIDs by "<client:name>", other random UUIDs by "<uuid:n>", drops timestamps and keeps only the
 * known instances in instancesList ( the server may hold instances of other runs ).
 */
class Tokens {
	#map = new Map( );

	/**
	 * @param {string} UUID
	 * @param {string} token
	 */
	set ( UUID, token ) {
		this.#map.set( UUID, token );
	}

	/**
	 * @param {*} value - JSON value
	 * @returns {*} normalized copy
	 */
	normalize ( value ) {
		if ( typeof value == "string" ) {
			if ( UUID_PATTERN.test( value ) && !value.startsWith( "00000000-0000-" ) ) {
				if ( !this.#map.has( value ) ) {
					this.#map.set( value, `<uuid:${ this.#map.size }>` );
				}
				return this.#map.get( value );
			}
			return value;
		}
		if ( Array.isArray( value ) ) {
			return value.map( item => this.normalize( item ) );
		}
		if ( value !== null && typeof value == "object" ) {
			const copy = { };
			for ( const [ key, item ] of Object.entries( value ) ) {
				if ( key == "timestamp" ) {
					continue;
				}
				copy[ key ] = key == "instancesList" && Array.isArray( item )
					? item.filter( UUID => UUID == REGISTRY_UUID || this.#map.has( UUID ) ).map( UUID => this.normalize( UUID ) )
					: this.normalize( item );
			}
			return copy;
		}
		return value;
	}
}

/**
 * Module payloads made by a JS registry, so flows send the same payloads a client sends.
 * @param {( registry: ModulesRegistry ) => void} fn - makes synced changes
 * @returns {Object[]} payloads
 */
function modulePayloads ( fn ) {
	const payloads = [ ];
	const registry = new ModulesRegistry( ( payload ) => payloads.push( payload ) );
	fn( registry );
	return payloads.map( payload => ( { ...payload, timestamp: 0 } ) );
}

const INSTANCE = "<instance>";

/**
 * Flow action helpers. "instance" in data is replaced by the flow instance UUID.
 */
const connect = ( client ) => ( { client, connect: true } );
const identify = ( client, text ) => ( { client, identify: text } );
const raw = ( client, text ) => ( { client, raw: text } );
const system = ( client, command, data ) => ( { client, send: { scope: SYSTEM, payload: { command, data } } } );
const module = ( client, payload, senderUUID ) => ( { client, send: { scope: MODULE, payload }, ...( senderUUID ? { senderUUID } : { } ) } );
const close = ( client ) => ( { client, close: true } );

const SCALAR = fixedUUID( 980 );

/** @type {Array<{ name: string, description: string, steps: Object[] }>} */
const flows = [
	{ name: "handshake", description: "A client identifies with { UUID } and gets the instance list.", steps: [
		connect( "a" ),
	] },
	{ name: "identify_invalid", description: "A first message that is not { UUID } closes the connection with code 1008.", steps: [
		identify( "a", "not json" ),
	] },
	{ name: "malformed", description: "Malformed messages are ignored: no answer, and the server still accepts new clients.", steps: [
		connect( "a" ),
		...[ "not json", "null", "42", "{}",
			JSON.stringify( { scope: MODULE } ),
			JSON.stringify( { scope: "UNKNOWN", payload: { } } ),
			JSON.stringify( { scope: SYSTEM, payload: { command: "INSTANCE_JOIN" } } ),
			JSON.stringify( { scope: SYSTEM, payload: { command: "NOT_A_COMMAND", data: { } } } ),
		].map( text => raw( "a", text ) ),
		connect( "b" ),
	] },
	{ name: "unknown_instance", description: "Instance commands on an instance that does not exist are ignored.", steps: [
		connect( "a" ),
		...[ "INSTANCE_JOIN", "INSTANCE_LEAVE", "INSTANCE_CLEAR", "INSTANCE_REMOVE" ].map( command =>
			system( "a", command, { instanceUUID: INSTANCE, userUUID: "a" } ) ),
	] },
	{ name: "instance_lifecycle", description: "Add, join, module forwarding, late join with the server state, leave, remove.", steps: [
		connect( "a" ),
		connect( "b" ),
		system( "a", "INSTANCE_ADD", { instanceUUID: INSTANCE } ),
		system( "a", "INSTANCE_JOIN", { instanceUUID: INSTANCE, userUUID: "a" } ),
		system( "b", "INSTANCE_JOIN", { instanceUUID: INSTANCE, userUUID: "b" } ),
		...modulePayloads( ( registry ) => {
			const scalar = registry.addModule( "ScalarModule", SCALAR, true );
			scalar.updateValue( 3.5, true );
			scalar.setLabel( "shared", true );
		} ).map( payload => module( "a", payload ) ),
		connect( "c" ),
		system( "c", "INSTANCE_JOIN", { instanceUUID: INSTANCE, userUUID: "c" } ),
		system( "b", "INSTANCE_LEAVE", { instanceUUID: INSTANCE, userUUID: "b" } ),
		...modulePayloads( ( registry ) => registry.addModule( "ScalarModule", SCALAR ).updateValue( 4, true ) ).map( payload => module( "a", payload ) ),
		system( "a", "INSTANCE_REMOVE", { instanceUUID: INSTANCE } ),
		close( "a" ),
		close( "c" ),
		connect( "d" ),
	] },
	{ name: "sender_rewrite", description: "The server forwards with the connection UUID as senderUUID, whatever the message says, and never echoes.", steps: [
		connect( "a" ),
		connect( "b" ),
		system( "a", "INSTANCE_ADD", { instanceUUID: INSTANCE } ),
		system( "a", "INSTANCE_JOIN", { instanceUUID: INSTANCE, userUUID: "a" } ),
		system( "b", "INSTANCE_JOIN", { instanceUUID: INSTANCE, userUUID: "b" } ),
		module( "a", { moduleUUID: REGISTRY_UUID, timestamp: 0, command: "ADD_MODULE", data: { type: "ScalarModule", UUID: fixedUUID( 981 ) } }, "b" ),
	] },
	{ name: "late_join_state", description: "A late joiner gets labels, Switch value, OPrimitive, GLTF lock and Scalar tags from the server copy.", steps: [
		connect( "a" ),
		system( "a", "INSTANCE_ADD", { instanceUUID: INSTANCE } ),
		system( "a", "INSTANCE_JOIN", { instanceUUID: INSTANCE, userUUID: "a" } ),
		...modulePayloads( ( registry ) => {
			registry.addModule( "ScalarModule", fixedUUID( 982 ), true ).setLabel( "late label", true );
			registry.getModule( fixedUUID( 982 ) ).addTag( "late tag", true );
			registry.addModule( "SwitchModule", fixedUUID( 983 ), true ).toggle( true, true );
			registry.addModule( "OPrimitiveModule", fixedUUID( 984 ), true ).setPrimitive( "Cone", true );
			registry.addModule( "GLTFModule", fixedUUID( 985 ), true ).setLock( true, true );
		} ).map( payload => module( "a", payload ) ),
		connect( "b" ),
		system( "b", "INSTANCE_JOIN", { instanceUUID: INSTANCE, userUUID: "b" } ),
	] },
];

/**
 * Replaces client names and "<instance>" in action data by real UUIDs.
 * @param {*} value
 * @param {Object<string, Client>} clients
 * @param {string} instanceUUID
 * @returns {*}
 */
function resolve ( value, clients, instanceUUID ) {
	if ( value === INSTANCE ) {
		return instanceUUID;
	}
	if ( typeof value == "string" && clients[ value ] ) {
		return clients[ value ].UUID;
	}
	if ( Array.isArray( value ) ) {
		return value.map( item => resolve( item, clients, instanceUUID ) );
	}
	if ( value !== null && typeof value == "object" ) {
		return Object.fromEntries( Object.entries( value ).map( ( [ key, item ] ) => [ key, key == "command" || key == "type" || key == "label" ? item : resolve( item, clients, instanceUUID ) ] ) );
	}
	return value;
}

/**
 * Runs one flow against the server.
 * @param {Object} flow
 * @returns {Promise<Object>} transcript
 */
async function recordFlow ( flow ) {
	const clients = { };
	const tokens = new Tokens( );
	const instanceUUID = crypto.randomUUID( );
	tokens.set( instanceUUID, INSTANCE );
	const steps = [ ];

	for ( const action of flow.steps ) {
		const client = clients[ action.client ] ??= new Client( action.client );
		tokens.set( client.UUID, `<client:${ client.name }>` );
		const step = { client: action.client };

		if ( action.connect ) {
			step.connect = { UUID: `<client:${ client.name }>` };
			await client.connect( JSON.stringify( { UUID: client.UUID } ) );
		}
		else if ( action.identify !== undefined ) {
			step.identify = action.identify;
			await client.connect( action.identify );
		}
		else if ( action.raw !== undefined ) {
			step.raw = action.raw;
			client.send( action.raw );
		}
		else if ( action.send ) {
			const senderUUID = action.senderUUID ?? action.client;
			const message = { scope: action.send.scope, senderUUID, payload: action.send.payload };
			step.send = tokens.normalize( resolve( message, clients, instanceUUID ) );
			client.send( JSON.stringify( resolve( message, clients, instanceUUID ) ) );
		}
		else if ( action.close ) {
			step.close = true;
			client.close( );
		}

		await wait( QUIET );
		step.received = { };
		for ( const other of Object.values( clients ) ) {
			if ( other.inbox.length ) {
				step.received[ other.name ] = tokens.normalize( other.inbox.splice( 0 ) );
			}
		}
		const closed = Object.values( clients ).filter( other => other.closeCode !== undefined && !other.reported && !( action.close && other == client ) );
		if ( closed.length ) {
			step.closed = Object.fromEntries( closed.map( other => [ other.name, other.closeCode ] ) );
		}
		for ( const other of Object.values( clients ) ) {
			other.reported ||= other.closeCode !== undefined;
		}
		steps.push( step );
	}

	for ( const client of Object.values( clients ) ) {
		if ( client.closeCode === undefined ) {
			client.close( );
		}
	}
	return { formatVersion: FORMAT_VERSION, name: flow.name, description: flow.description, steps };
}

/**
 * Records every flow.
 * @returns {Promise<Object[]>}
 */
async function recordAll ( ) {
	const transcripts = [ ];
	for ( const flow of flows ) {
		transcripts.push( await recordFlow( flow ) );
	}
	return transcripts;
}

/**
 * Compares a new recording with the files on disk.
 * @returns {Promise<number>} error count
 */
async function check ( ) {
	const errors = [ ];
	for ( const transcript of await recordAll( ) ) {
		const file = path.join( OUT, `${ transcript.name }.json` );
		if ( !fs.existsSync( file ) ) {
			errors.push( `${ transcript.name }: missing ${ file }` );
		}
		else if ( fs.readFileSync( file, "utf8" ) != JSON.stringify( transcript, null, "\t" ) + "\n" ) {
			errors.push( `${ transcript.name }: differs from a new recording` );
		}
	}
	for ( const error of errors ) {
		console.error( error );
	}
	console.log( `checked ${ flows.length } server transcripts: ${ errors.length } errors` );
	return errors.length;
}

if ( !process.argv.includes( "--check" ) ) {
	fs.mkdirSync( OUT, { recursive: true } );
	for ( const transcript of await recordAll( ) ) {
		fs.writeFileSync( path.join( OUT, `${ transcript.name }.json` ), JSON.stringify( transcript, null, "\t" ) + "\n" );
	}
	console.log( `recorded ${ flows.length } server transcripts to ${ OUT }` );
}
process.exitCode = await check( ) ? 1 : 0;
