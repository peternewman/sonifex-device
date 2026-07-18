// Import the necessary modules and classes
const { PassThrough } = require('stream')

// Define the test suite for SonifexD
describe('SonifexD', () => {
	let instance

	const SonifexD = require('./sonifexd');

	beforeEach(() => {
		var tunnel = new PassThrough()
		instance = new SonifexD({ stream: tunnel }, { disconnect: true })
		instance.emitter.emit = jest.fn()
	})

	afterEach(() => {
		jest.clearAllMocks()
	})

	describe('encode', () => {
		test('should handle fetching status', () => {
			expect(instance.encode('status?')).toMatchObject({
				"encoded": Buffer.from('SRQ:?\r', 'ascii'),
				"name": "SonifexDevice",
			})
		})

		test('should handle fetching version', () => {
			expect(instance.encode('VERSION?')).toMatchObject({
				"encoded": Buffer.from('VER:?\r', 'ascii'),
				"name": "SonifexDevice",
			})
		})

		test('should handle setting power on delay', () => {
			expect(instance.encode('powerOnDelay 42')).toMatchObject({
				"encoded": Buffer.from('POD:=42\r', 'ascii'),
				"name": "SonifexDevice",
			})
		})

		test('should handle setting description without space', () => {
			expect(instance.encode('description Foo')).toMatchObject({
				"encoded": Buffer.from('DES:=Foo\r', 'ascii'),
				"name": "SonifexDevice",
			})
		})

		test('should handle setting description with space', () => {
			expect(instance.encode('description Foo Bar')).toMatchObject({
				"encoded": Buffer.from('DES:=Foo Bar\r', 'ascii'),
				"name": "SonifexDevice",
			})
		})

	})

	describe('decode', () => {
		describe('valid data', () => {
			afterEach(() => {
				expect(instance.emitter.emit).toHaveBeenCalled()
			})

			const testVersionResponse = {
				"name": "SonifexDevice",
				"req": "version",
				"value": "1.23A",
			}

			const testStatusResponse = {
				"name": "SonifexDevice",
				"req": "status",
				"value": {"control": "23", "muteprogrammable": "45", "source": "TV"},
			}

			test('should handle normal version response', () => {
				expect(instance.decode(Buffer.from('VER:1.23A\r\n', 'ascii'))).toMatchObject(testVersionResponse)
			})

			test('should handle normal status response', () => {
				expect(instance.decode(Buffer.from('STA:01_23_45\r\n', 'ascii'))).toMatchObject(testStatusResponse)
			})
		})
	})
})
