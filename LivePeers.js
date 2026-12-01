import { Peer } from "./TestPeers.js";

const SCOPES = {
	SYSTEM: "SYSTEM",
	INSTANCE: "INSTANCE",
	MODULE: "MODULE",
};

const INSTANCE_COMMANDS = {
	INSTANCE_LIST: "INSTANCE_LIST",
	INSTANCE_ADD: "INSTANCE_ADD",
	INSTANCE_REMOVE: "INSTANCE_REMOVE",
	INSTANCE_JOIN: "INSTANCE_JOIN",
	INSTANCE_LEAVE: "INSTANCE_LEAVE",
};

/**
 * A Peer connected to a running SyncModules_Server through its own WebSocket.
 * Protocol copied from the clients' ClientNetwork / ClientManager:
 * identify with { UUID }, then messages { scope, senderUUID, payload }.
 */
class LivePeer extends Peer {
	#UUID = crypto.randomUUID( );
	#socket;
	#onActivity;
	#systemListeners = new Set( );

	/**
	 * @param {string} name
	 * @param {( ) => void} onActivity - called on every received message ( used by flush )
	 */
	constructor ( name, onActivity ) {
		super( name, ( payload ) => this.send( SCOPES.MODULE, payload ) );
		this.#onActivity = onActivity;
	}

	get UUID ( ) {
		return this.#UUID;
	}

	/**
	 * Opens the socket and identifies.
	 * @param {string} url - e.g. "ws://localhost:3000"
	 * @returns {Promise<void>}
	 */
	connect ( url ) {
		return new Promise( ( resolve, reject ) => {
			this.#socket = new WebSocket( url );
			this.#socket.onopen = ( ) => {
				this.#socket.send( JSON.stringify( { UUID: this.#UUID } ) );
				resolve( );
			};
			this.#socket.onerror = ( ) => reject( new Error( `LivePeer: cannot connect to ${ url }` ) );
			this.#socket.onmessage = ( event ) => this.#handleMessage( event.data );
		} );
	}

	/**
	 * @param {string} scope
	 * @param {Object} payload
	 */
	send ( scope, payload ) {
		this.sendRaw( JSON.stringify( { scope, senderUUID: this.#UUID, payload } ) );
	}

	/**
	 * Sends a message as is ( server robustness tests ).
	 * @param {string} text
	 */
	sendRaw ( text ) {
		this.#socket?.send( text );
	}

	/**
	 * Resolves on the first SYSTEM payload accepted by predicate.
	 * @param {( payload: Object ) => boolean} predicate
	 * @param {number} [timeout] - ms
	 * @returns {Promise<Object>}
	 */
	waitForSystem ( predicate, timeout = 2000 ) {
		return new Promise( ( resolve, reject ) => {
			const timer = setTimeout( ( ) => {
				this.#systemListeners.delete( listener );
				reject( new Error( `LivePeer ${ this.name }: system message timeout` ) );
			}, timeout );

			const listener = ( payload ) => {
				if ( predicate( payload ) ) {
					clearTimeout( timer );
					this.#systemListeners.delete( listener );
					resolve( payload );
				}
			};
			this.#systemListeners.add( listener );
		} );
	}

	close ( ) {
		this.#socket?.close( );
	}

	#handleMessage ( message ) {
		const { scope, payload } = JSON.parse( message );
		this.#onActivity( );

		switch ( scope ) {
			case SCOPES.SYSTEM:
				this.#systemListeners.forEach( listener => listener( payload ) );
				break;
			case SCOPES.MODULE:
				this.receive( payload );
				break;
		}
	}
}

/**
 * Same interface as TestPeers, against a running server.
 * Each network creates its own server instance ( INSTANCE_ADD ) so tests don't see
 * the debug instance or each other, and removes it on close.
 *
 * Limits compared to memory mode: no access to the server registry, no global message log,
 * flush( ) waits for the network to be quiet instead of draining a queue.
 */
export default class LivePeers {
	static mode = "live";
	static url = "ws://localhost:3000";

	#url;
	#instanceUUID = crypto.randomUUID( );
	#peers = [ ];
	#lastActivity = performance.now( );
	#quiet;

	/**
	 * @param {Object} [options]
	 * @param {string} [options.url]
	 * @param {number} [options.quiet] - ms without message before flush resolves
	 */
	constructor ( { url = LivePeers.url, quiet = 80 } = { } ) {
		this.#url = url;
		this.#quiet = quiet;
	}

	/**
	 * Creates a network with n peers already joined and flushed.
	 * @param {number} n
	 * @param {Object} [options] - see constructor
	 * @returns {Promise<LivePeers>}
	 */
	static async create ( n = 2, options ) {
		const network = new LivePeers( options );
		for ( let i = 0; i < n; ++i ) {
			await network.addPeer( );
		}
		await network.flush( );
		network.resetLogs( );
		return network;
	}

	/** @returns {string} server instance of this network */
	get instanceUUID ( ) {
		return this.#instanceUUID;
	}

	/** @returns {Peer[]} */
	get peers ( ) {
		return [ ...this.#peers ];
	}

	get server ( ) {
		throw new Error( "LivePeers: server registry is not reachable in live mode" );
	}

	get messages ( ) {
		throw new Error( "LivePeers: global message log is not available in live mode, use peer.sent / peer.received" );
	}

	/**
	 * Connects and joins a new peer to this network's instance.
	 * @param {Object} [options]
	 * @param {boolean} [options.sendStateOnJoin] - send own states after joining, like ClientManager
	 * @returns {Promise<Peer>}
	 */
	async addPeer ( { sendStateOnJoin = true } = { } ) {
		const peer = new LivePeer( `peer${ this.#peers.length }`, ( ) => this.#lastActivity = performance.now( ) );
		await peer.connect( this.#url );

		if ( this.#peers.length == 0 ) {
			const listed = peer.waitForSystem( ( { command, data } ) =>
				command == INSTANCE_COMMANDS.INSTANCE_LIST
				&& ( data?.instancesList ?? data )?.includes?.( this.#instanceUUID )
			);
			peer.send( SCOPES.SYSTEM, {
				command: INSTANCE_COMMANDS.INSTANCE_ADD,
				data: { instanceUUID: this.#instanceUUID },
			} );
			await listed;
		}

		peer.send( SCOPES.SYSTEM, {
			command: INSTANCE_COMMANDS.INSTANCE_JOIN,
			data: { instanceUUID: this.#instanceUUID, userUUID: peer.UUID },
		} );

		if ( sendStateOnJoin ) {
			for ( const state of peer.joinStates( ) ) {
				peer.send( SCOPES.MODULE, state );
			}
		}

		this.#peers.push( peer );
		return peer;
	}

	/**
	 * Disconnects a peer.
	 * @param {Peer} peer
	 */
	removePeer ( peer ) {
		peer.close( );
		this.#peers = this.#peers.filter( other => other !== peer );
	}

	/**
	 * Waits until no message has been received for `quiet` ms.
	 * @param {number} [timeout] - ms
	 * @returns {Promise<void>}
	 */
	async flush ( timeout = 3000 ) {
		this.#lastActivity = performance.now( );
		const start = performance.now( );
		while ( performance.now( ) - this.#lastActivity < this.#quiet ) {
			if ( performance.now( ) - start > timeout ) {
				throw new Error( "LivePeers.flush: network never went quiet, echo loop?" );
			}
			await new Promise( resolve => setTimeout( resolve, 10 ) );
		}
	}

	resetLogs ( ) {
		this.#peers.forEach( peer => peer.resetLogs( ) );
	}

	/**
	 * Removes the instance ( its users leave it ) and disconnects every peer.
	 * Needs a server handling INSTANCE_REMOVE with joined users ( SyncModules_Server refactor ):
	 * older servers crash later on the next message of a removed user.
	 */
	close ( ) {
		const peers = [ ...this.#peers ];
		peers[ 0 ]?.send( SCOPES.SYSTEM, {
			command: INSTANCE_COMMANDS.INSTANCE_REMOVE,
			data: { instanceUUID: this.#instanceUUID },
		} );
		/// let the server process before closing the sockets
		setTimeout( ( ) => peers.forEach( peer => peer.close( ) ), 50 );
	}
}
