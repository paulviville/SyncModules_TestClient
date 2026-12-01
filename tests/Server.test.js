import Assert from "../Assert.js";
import { withNetwork } from "../Network.js";

/**
 * Live-only tests of SyncModules_Server robustness: messages that crashed the server before the
 * Phase 3 refactor. Each test ends by checking the server still answers a new connection.
 */

const SYSTEM = "SYSTEM";
const MODULE = "MODULE";

/**
 * Raw client: identified socket with a log of received messages.
 */
class RawClient {
	UUID = crypto.randomUUID( );
	received = [ ];
	closeEvent;
	#socket;

	/**
	 * @param {string} url
	 * @param {Object|string|undefined} [identification] - first message, { UUID } if omitted
	 * @returns {Promise<RawClient>}
	 */
	static async connect ( url, identification ) {
		const client = new RawClient( );
		await new Promise( ( resolve, reject ) => {
			client.#socket = new WebSocket( url );
			client.#socket.onopen = ( ) => {
				const first = identification ?? { UUID: client.UUID };
				client.#socket.send( typeof first == "string" ? first : JSON.stringify( first ) );
				resolve( );
			};
			client.#socket.onerror = ( ) => reject( new Error( `RawClient: cannot connect to ${ url }` ) );
			client.#socket.onmessage = ( event ) => client.received.push( JSON.parse( event.data ) );
			client.#socket.onclose = ( event ) => client.closeEvent = event;
		} );
		return client;
	}

	/** @param {string} text - sent as is */
	sendRaw ( text ) {
		this.#socket.send( text );
	}

	/**
	 * @param {string} scope
	 * @param {Object} payload
	 * @param {string} [senderUUID]
	 */
	send ( scope, payload, senderUUID = this.UUID ) {
		this.sendRaw( JSON.stringify( { scope, senderUUID, payload } ) );
	}

	/**
	 * @param {( message: Object ) => boolean} predicate
	 * @param {number} [timeout]
	 * @returns {Promise<Object>}
	 */
	async waitFor ( predicate, timeout = 1500 ) {
		const start = performance.now( );
		while ( performance.now( ) - start < timeout ) {
			const message = this.received.find( predicate );
			if ( message )
				return message;
			await wait( 20 );
		}
		throw new Error( "RawClient: no matching message" );
	}

	close ( ) {
		this.#socket.close( );
	}
}

function wait ( ms ) {
	return new Promise( resolve => setTimeout( resolve, ms ) );
}

/**
 * Throws if the server does not answer a new connection with INSTANCE_LIST.
 * @param {string} url
 */
async function assertServerAlive ( url ) {
	await wait( 100 );
	const client = await RawClient.connect( url );
	try {
		const list = await client.waitFor( ( { scope, payload } ) => scope == SYSTEM && payload.command == "INSTANCE_LIST" );
		Assert.ok( Array.isArray( list.payload.data.instancesList ), "INSTANCE_LIST data is { instancesList }" );
	} finally {
		client.close( );
	}
}

export default function ( { describe, it } ) {
	const live = { modes: [ "live" ] };

	describe( "Server", ( ) => {
		it( "ignores malformed messages", async ( context ) => {
			const url = context.options.url;
			const client = await RawClient.connect( url );
			for ( const text of [
				"not json",
				"null",
				"42",
				"{}",
				JSON.stringify( { scope: MODULE } ),
				JSON.stringify( { scope: "UNKNOWN", payload: { } } ),
				JSON.stringify( { scope: SYSTEM, payload: { command: "INSTANCE_JOIN" } } ),
				JSON.stringify( { scope: SYSTEM, payload: { command: "NOT_A_COMMAND", data: { } } } ),
			] ) {
				client.sendRaw( text );
			}
			client.close( );
			await assertServerAlive( url );
		}, live );

		it( "closes a connection that does not identify", async ( context ) => {
			const url = context.options.url;
			const client = await RawClient.connect( url, "not json" );
			await wait( 200 );
			Assert.equal( client.closeEvent?.code, 1008 );
			await assertServerAlive( url );
		}, live );

		it( "ignores commands on unknown instances", async ( context ) => {
			const url = context.options.url;
			const client = await RawClient.connect( url );
			const instanceUUID = crypto.randomUUID( );
			for ( const command of [ "INSTANCE_JOIN", "INSTANCE_LEAVE", "INSTANCE_CLEAR", "INSTANCE_REMOVE" ] ) {
				client.send( SYSTEM, { command, data: { instanceUUID, userUUID: client.UUID } } );
			}
			client.close( );
			await assertServerAlive( url );
		}, live );

		it( "INSTANCE_REMOVE with joined users, then their messages and disconnection", async ( context ) => {
			const url = context.options.url;
			const instanceUUID = crypto.randomUUID( );
			const a = await RawClient.connect( url );
			const b = await RawClient.connect( url );
			a.send( SYSTEM, { command: "INSTANCE_ADD", data: { instanceUUID } } );
			await a.waitFor( ( { payload } ) => payload.data?.instancesList?.includes( instanceUUID ) );
			for ( const client of [ a, b ] ) {
				client.send( SYSTEM, { command: "INSTANCE_JOIN", data: { instanceUUID, userUUID: client.UUID } } );
			}
			await wait( 100 );

			a.send( SYSTEM, { command: "INSTANCE_REMOVE", data: { instanceUUID } } );
			const list = await b.waitFor( ( { payload } ) =>
				payload.command == "INSTANCE_LIST" && !payload.data.instancesList.includes( instanceUUID ) );
			Assert.ok( list, "users are told the instance is gone" );

			b.send( MODULE, { moduleUUID: "00000000-0000-0000-0000-000000000000", timestamp: 0, command: "ADD_MODULE", data: { type: "ScalarModule", UUID: crypto.randomUUID( ) } } );
			b.send( SYSTEM, { command: "INSTANCE_LEAVE", data: { instanceUUID, userUUID: b.UUID } } );
			a.close( );
			b.close( );
			await assertServerAlive( url );
		}, live );

		it( "INSTANCE_ADD of an existing instance keeps its modules", async ( context ) => {
			await withNetwork( context, 1, async ( network ) => {
				const [ peer0 ] = network.peers;
				const UUID = crypto.randomUUID( );
				peer0.registry.addModule( "ScalarModule", UUID, true );
				await network.flush( );

				peer0.send( SYSTEM, { command: "INSTANCE_ADD", data: { instanceUUID: network.instanceUUID } } );
				await network.flush( );

				const late = await network.addPeer( { sendStateOnJoin: false } );
				await network.flush( );
				Assert.ok( late.registry.getModule( UUID ), "late joiner received the module" );
			} );
		}, live );

		it( "uses the connection UUID as sender, not the message field", async ( context ) => {
			await withNetwork( context, 2, async ( network ) => {
				const [ peer0, peer1 ] = network.peers;
				const UUID = crypto.randomUUID( );
				/// spoofed senderUUID: an older server forwarded to everyone but peer1, peer0 included
				const payload = { moduleUUID: "00000000-0000-0000-0000-000000000000", timestamp: Date.now( ), command: "ADD_MODULE", data: { type: "ScalarModule", UUID } };
				peer0.sendRaw( JSON.stringify( { scope: MODULE, senderUUID: peer1.UUID, payload } ) );
				await network.flush( );

				Assert.ok( peer1.registry.getModule( UUID ), "peer1 received the module" );
				Assert.equal( peer0.received.filter( received => received.data?.UUID == UUID ).length, 0, "no echo to the sender" );
			} );
		}, live );

		it( "late joiner receives labels, Switch value, OPrimitive and GLTF lock", async ( context ) => {
			await withNetwork( context, 1, async ( network ) => {
				const [ peer0 ] = network.peers;
				const scalar = peer0.registry.addModule( "ScalarModule", crypto.randomUUID( ), true );
				const toggle = peer0.registry.addModule( "SwitchModule", crypto.randomUUID( ), true );
				const primitive = peer0.registry.addModule( "OPrimitiveModule", crypto.randomUUID( ), true );
				const gltf = peer0.registry.addModule( "GLTFModule", crypto.randomUUID( ), true );
				await network.flush( );
				scalar.setLabel( "late label", true );
				toggle.toggle( true, true );
				primitive.setPrimitive( "Cone", true );
				gltf.setLock( true, true );
				await network.flush( );

				const late = await network.addPeer( { sendStateOnJoin: false } );
				await network.flush( );
				Assert.equal( late.registry.getModule( scalar.UUID )?.label, "late label" );
				Assert.equal( late.registry.getModule( toggle.UUID )?.value, true );
				Assert.equal( late.registry.getModule( primitive.UUID )?.primitive, "Cone" );
				Assert.equal( late.registry.getModule( gltf.UUID )?.lock, true );
			} );
		}, live );
	} );
}
