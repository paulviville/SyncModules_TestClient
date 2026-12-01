/**
 * Error thrown by every failed assertion.
 * Carries the actual and expected values so the runner can display them.
 */
export class AssertionError extends Error {
	/**
	 * @param {string} message
	 * @param {*} [actual]
	 * @param {*} [expected]
	 */
	constructor ( message, actual, expected ) {
		super( message );
		this.name = "AssertionError";
		this.actual = actual;
		this.expected = expected;
	}
}

/**
 * Minimal assertion helpers, no dependencies.
 * Deep comparisons work on JSON-like data (objects, arrays, primitives).
 */
const Assert = {
	/**
	 * Fails if value is falsy.
	 * @param {*} value
	 * @param {string} [message]
	 */
	ok ( value, message = "expected value to be truthy" ) {
		if ( !value ) {
			throw new AssertionError( message, value, true );
		}
	},

	/**
	 * Strict equality ( === ).
	 * @param {*} actual
	 * @param {*} expected
	 * @param {string} [message]
	 */
	equal ( actual, expected, message = "values are not strictly equal" ) {
		if ( actual !== expected ) {
			throw new AssertionError( message, actual, expected );
		}
	},

	/**
	 * Structural equality, key order ignored.
	 * @param {*} actual
	 * @param {*} expected
	 * @param {string} [message]
	 */
	deepEqual ( actual, expected, message = "values are not deeply equal" ) {
		const path = Assert.diff( actual, expected, false );
		if ( path !== undefined ) {
			throw new AssertionError( `${ message } (at ${ path || "<root>" })`, actual, expected );
		}
	},

	/**
	 * Structural inclusion: every key of expected must exist in actual with an equal value,
	 * actual may have extra object keys. Arrays must have the same length.
	 * @param {*} actual
	 * @param {*} expected
	 * @param {string} [message]
	 */
	contains ( actual, expected, message = "value does not contain expected" ) {
		const path = Assert.diff( actual, expected, true );
		if ( path !== undefined ) {
			throw new AssertionError( `${ message } (at ${ path || "<root>" })`, actual, expected );
		}
	},

	/**
	 * Fails unless fn throws.
	 * @param {Function} fn
	 * @param {string} [message]
	 */
	throws ( fn, message = "expected function to throw" ) {
		try {
			fn( );
		} catch ( error ) {
			return error;
		}
		throw new AssertionError( message );
	},

	/**
	 * Fails if fn throws, reports the thrown error.
	 * @param {Function} fn
	 * @param {string} [message]
	 */
	doesNotThrow ( fn, message = "expected function not to throw" ) {
		try {
			fn( );
		} catch ( error ) {
			throw new AssertionError( `${ message }: ${ error?.message ?? error }`, error );
		}
	},

	/**
	 * Returns the path of the first difference between actual and expected, undefined if none.
	 * @param {*} actual
	 * @param {*} expected
	 * @param {boolean} subset - allow extra object keys in actual
	 * @param {string} [path]
	 * @returns {string|undefined}
	 */
	diff ( actual, expected, subset, path = "" ) {
		if ( Object.is( actual, expected ) ) {
			return undefined;
		}

		if ( typeof actual != "object" || typeof expected != "object" || actual === null || expected === null ) {
			return path;
		}

		if ( Array.isArray( actual ) != Array.isArray( expected ) ) {
			return path;
		}

		if ( Array.isArray( expected ) ) {
			if ( actual.length != expected.length ) {
				return `${ path }.length`;
			}
			for ( let i = 0; i < expected.length; ++i ) {
				const childPath = Assert.diff( actual[ i ], expected[ i ], subset, `${ path }[${ i }]` );
				if ( childPath !== undefined ) {
					return childPath;
				}
			}
			return undefined;
		}

		const expectedKeys = Object.keys( expected );
		if ( !subset && Object.keys( actual ).length != expectedKeys.length ) {
			return `${ path }{keys}`;
		}

		for ( const key of expectedKeys ) {
			if ( !( key in actual ) ) {
				return `${ path }.${ key }`;
			}
			const childPath = Assert.diff( actual[ key ], expected[ key ], subset, `${ path }.${ key }` );
			if ( childPath !== undefined ) {
				return childPath;
			}
		}
		return undefined;
	},
};

Object.freeze( Assert );
export default Assert;
