import ModulesRegistry from "./SyncModules/Core/ModulesRegistry.js";

/**
 * @typedef {{ moduleUUID: string, timestamp: number, command: string, data: object }} Payload
 */

/**
 * @typedef {Object} LoggedMessage
 * @property {string} from - peer name or "server"
 * @property {string} to - peer name or "server"
 * @property {Payload} payload - parsed copy
 */

/**
 * A simulated client: one ModulesRegistry plus what it sent and received.
 * Routing of incoming payloads mirrors the clients' ClientManager.#onModuleMessage.
 */
export class Peer {
	#name;
	#registry;
	#sent = [ ];
	#received = [ ];

	/**
	 * @param {string} name
	 * @param {( payload: Payload ) => void} sendFn - called for every payload the registry outputs
	 */
	constructor ( name, sendFn ) {
		this.#name = name;
		this.#registry = new ModulesRegistry( ( payload ) => {
			this.#sent.push( payload );
			sendFn( payload );
		} );
	}

	get name ( ) {
		return this.#name;
	}

	/** @returns {ModulesRegistry} */
	get registry ( ) {
		return this.#registry;
	}

	/** @returns {Payload[]} payloads output by this peer */
	get sent ( ) {
		return this.#sent;
	}

	/** @returns {Payload[]} payloads received by this peer */
	get received ( ) {
		return this.#received;
	}

	/**
	 * Applies an incoming payload, like a client does.
	 * @param {Payload} payload
	 */
	receive ( payload ) {
		this.#received.push( payload );
		const module = this.#registry.getModule( payload.moduleUUID );
		module?.input( payload );
	}

	/**
	 * Payloads a client sends right after joining (ClientManager.#bufferizeRegistryState).
	 * @returns {Payload[]}
	 */
	joinStates ( ) {
		const states = [ ];
		for ( const [ UUID, module ] of this.#registry.modules ) {
			states.push( module.outputState( ) );
		}
		return states;
	}

	/**
	 * Clears sent / received logs.
	 */
	resetLogs ( ) {
		this.#sent.length = 0;
		this.#received.length = 0;
	}
}

/**
 * In-memory network that mimics SyncModules_Server for one instance:
 * - a server-side ModulesRegistry applies every module payload ( Instance.input ),
 * - the payload is relayed to every other peer ( ServerManager.#onModuleMessage ),
 * - server registry outputs go to every peer ( Instance.output ),
 * - joining peers receive the registry state then each module state ( Instance.outputState ),
 *   then send their own states like ClientManager does on open.
 *
 * Every message goes through JSON.stringify / JSON.parse to catch non-serializable data.
 * Delivery is queued: nothing is delivered until flush( ).
 */
export default class TestPeers {
	static mode = "memory";

	#peers = [ ];
	#queue = [ ]; /// { from, to, json }
	#messages = [ ]; /// LoggedMessage
	#server;
	#maxSteps;

	/**
	 * @param {Object} [options]
	 * @param {number} [options.maxSteps] - delivery limit for one flush, protects against echo loops
	 */
	constructor ( { maxSteps = 10000 } = { } ) {
		this.#maxSteps = maxSteps;
		this.#server = new ModulesRegistry( ( payload ) => {
			for ( const peer of this.#peers ) {
				this.#enqueue( "server", peer.name, payload );
			}
		} );
	}

	/**
	 * Creates a network with n peers already joined and flushed.
	 * @param {number} n
	 * @param {Object} [options] - see constructor
	 * @returns {Promise<TestPeers>}
	 */
	static async create ( n = 2, options ) {
		const network = new TestPeers( options );
		for ( let i = 0; i < n; ++i ) {
			await network.addPeer( );
		}
		await network.flush( );
		network.resetLogs( );
		return network;
	}

	/** @returns {Peer[]} */
	get peers ( ) {
		return [ ...this.#peers ];
	}

	/** @returns {ModulesRegistry} server-side registry ( memory mode only ) */
	get server ( ) {
		return this.#server;
	}

	/** @returns {LoggedMessage[]} every delivered message since last resetLogs */
	get messages ( ) {
		return this.#messages;
	}

	/**
	 * Adds and joins a new peer. Join messages are queued, call flush( ) to deliver.
	 * @param {Object} [options]
	 * @param {boolean} [options.sendStateOnJoin] - send own states after joining, like ClientManager
	 * @returns {Promise<Peer>}
	 */
	async addPeer ( { sendStateOnJoin = true } = { } ) {
		const name = `peer${ this.#peers.length }`;
		const peer = new Peer( name, ( payload ) => this.#enqueue( name, "server", payload ) );
		this.#peers.push( peer );

		/// Instance.outputState
		this.#enqueue( "server", name, this.#server.outputState( ) );
		for ( const [ UUID, module ] of this.#server.modules ) {
			if ( module.type == this.#server.type ) {
				continue;
			}
			this.#enqueue( "server", name, module.outputState( ) );
		}

		/// ClientManager onOpen
		if ( sendStateOnJoin ) {
			for ( const state of peer.joinStates( ) ) {
				this.#enqueue( name, "server", state );
			}
		}

		return peer;
	}

	/**
	 * Removes a peer, no message is sent ( the server does not clean up on disconnect ).
	 * @param {Peer} peer
	 */
	removePeer ( peer ) {
		this.#peers = this.#peers.filter( other => other !== peer );
		this.#queue = this.#queue.filter( item => item.to != peer.name && item.from != peer.name );
	}

	/**
	 * Delivers queued messages until the network is quiet.
	 * @returns {Promise<void>}
	 */
	async flush ( ) {
		let steps = 0;
		while ( this.#queue.length ) {
			if ( ++steps > this.#maxSteps ) {
				this.#queue.length = 0;
				throw new Error( `TestPeers.flush: more than ${ this.#maxSteps } deliveries, echo loop?` );
			}

			const { from, to, json } = this.#queue.shift( );
			const payload = JSON.parse( json );
			this.#messages.push( { from, to, payload } );

			if ( to == "server" ) {
				this.#server.getModule( payload.moduleUUID )?.input( payload );
				for ( const peer of this.#peers ) {
					if ( peer.name != from ) {
						this.#enqueue( from, peer.name, JSON.parse( json ) );
					}
				}
			} else {
				this.#peers.find( peer => peer.name == to )?.receive( payload );
			}
		}
	}

	/**
	 * Clears message logs of the network and of every peer.
	 */
	resetLogs ( ) {
		this.#messages.length = 0;
		this.#peers.forEach( peer => peer.resetLogs( ) );
	}

	close ( ) {
		this.#queue.length = 0;
		this.#peers.length = 0;
	}

	#enqueue ( from, to, payload ) {
		this.#queue.push( { from, to, json: JSON.stringify( payload ) } );
	}
}
