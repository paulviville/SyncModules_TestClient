/**
 * @typedef {Object} TestResult
 * @property {string} name - full name "suite > test"
 * @property {"pass"|"fail"|"skip"} status
 * @property {number} duration - ms
 * @property {Error} [error]
 */

/**
 * @typedef {Object} TestContext
 * Context handed to each test function.
 * @property {string} mode - "memory" | "live"
 * @property {Object} options - options given to TestRunner.run
 */

/**
 * Minimal dependency-free test runner for the browser.
 *
 * Test files export a default function receiving the runner:
 * ```js
 * export default function ( { describe, it } ) {
 * 	describe( "ScalarModule", ( ) => {
 * 		it( "syncs value", async ( context ) => { ... } );
 * 	} );
 * }
 * ```
 */
export default class TestRunner {
	#tests = [ ]; /// { name, fn, modes }
	#suites = [ ]; /// current describe stack
	#listeners = new Set( );

	constructor ( ) {
		this.describe = this.describe.bind( this );
		this.it = this.it.bind( this );
	}

	/**
	 * Groups tests under a name.
	 * @param {string} name
	 * @param {Function} body - synchronous, registers tests
	 */
	describe ( name, body ) {
		this.#suites.push( name );
		try {
			body( );
		} finally {
			this.#suites.pop( );
		}
	}

	/**
	 * Registers a test.
	 * @param {string} name
	 * @param {( context: TestContext ) => ( void | Promise<void> )} fn
	 * @param {Object} [options]
	 * @param {string[]} [options.modes] - modes the test runs in, default both "memory" and "live"
	 */
	it ( name, fn, { modes = [ "memory", "live" ] } = { } ) {
		this.#tests.push( {
			name: [ ...this.#suites, name ].join( " > " ),
			fn,
			modes,
		} );
	}

	/**
	 * Loads test files.
	 * @param {Array<( runner: TestRunner ) => void>} registerFns - default exports of test files
	 */
	load ( registerFns ) {
		for ( const register of registerFns ) {
			register( this );
		}
	}

	/**
	 * Subscribes to results as they come.
	 * @param {( result: TestResult ) => void} callback
	 * @returns {( ) => void} unsubscribe
	 */
	onResult ( callback ) {
		this.#listeners.add( callback );
		return ( ) => this.#listeners.delete( callback );
	}

	get testNames ( ) {
		return this.#tests.map( test => test.name );
	}

	/**
	 * Runs tests sequentially.
	 * @param {Object} [options]
	 * @param {string} [options.filter] - case-insensitive substring of the test full name
	 * @param {string} [options.mode] - "memory" | "live"
	 * @param {number} [options.timeout] - per test, ms
	 * @returns {Promise<TestResult[]>}
	 */
	async run ( options = { } ) {
		const { filter = "", mode = "memory", timeout = 5000 } = options;
		const results = [ ];

		for ( const test of this.#tests ) {
			if ( filter && !test.name.toLowerCase( ).includes( filter.toLowerCase( ) ) ) {
				continue;
			}

			let result;
			if ( !test.modes.includes( mode ) ) {
				result = { name: test.name, status: "skip", duration: 0 };
			} else {
				const start = performance.now( );
				try {
					await this.#withTimeout( test.fn( { mode, options } ), timeout );
					result = { name: test.name, status: "pass", duration: performance.now( ) - start };
				} catch ( error ) {
					result = { name: test.name, status: "fail", duration: performance.now( ) - start, error };
				}
			}

			results.push( result );
			this.#listeners.forEach( callback => callback( result ) );
		}

		return results;
	}

	#withTimeout ( promise, timeout ) {
		let timer;
		const timeoutPromise = new Promise( ( _, reject ) => {
			timer = setTimeout( ( ) => reject( new Error( `timeout after ${ timeout } ms` ) ), timeout );
		} );

		return Promise.race( [ Promise.resolve( promise ), timeoutPromise ] )
			.finally( ( ) => clearTimeout( timer ) );
	}
}
