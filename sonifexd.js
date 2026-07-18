const RAW = require('raw-device');
const fs = require('fs');
const xml2js = require('xml2js');

/* SonifexD object uses RAW object as its prototype */
SonifexD.prototype = Object.create(RAW.prototype);
SonifexD.prototype.constructor = SonifexD;

SonifexD.prototype.addressDefaults = {
    name: 'SonifexDevice',
	//tcp
	port: 1234,
	//serial
	baudRate: 19200,
	dataBits: 8,
	parity: 'even',
	stopBits: 1
}

SonifexD.prototype.optionsDefaults = {
	disconnect: true,
	encoding: null,
	wDuration: 1000,
	rDuration: 1000,
	dataName: 'sonifex-desktop-monitor.xml',
	splitter: {
		timeout: 700
	}
}

/**
 * Constructor for SonifexD object
 * @constructor
 * @param {AddressObject} address
 * @param {OptionsObject} [options]
 */
function SonifexD(address, options={}) {
	RAW.call(this, address, options);
	this.data;
	let dataName = this.options.dataName;
	let parser = new xml2js.Parser({mergeAttrs: true, explicitArray: false});
	let dataXML = fs.readFileSync(__dirname + '/' + dataName);
	parser.parseString(dataXML, (err, json) => {
		this.data = json;
	});
}

/**
 * Encode command for device using its communication protocol
 * @param {string} cmd  - command to encode
 * @returns {CommandObject} cmdObj
 */
SonifexD.prototype.encode = function(cmd){
	if (cmd.startsWith('#')) {
		let co = this.special(cmd);
		return co;
	}
	let res = /(\w+)(\?)? ?([\w-, ]*)/.exec(cmd)
	if (!res) {
		return;
	}
	let name = res[1];
	let mode = res[2];
	let parama = res[3].split(',');
	parama = parama.map(par => par.trim());
	let cmdObj = {
		name: this.name,
		command: cmd
	}
	if (mode == '?') {
		cmdObj = Object.assign(cmdObj, this.getCommand(name, parama))
	} else {
		cmdObj = Object.assign(cmdObj, this.setCommand(name, parama))
	}
	return cmdObj
}

SonifexD.prototype.setCommand = function(name, params) {
	let code = name;
	let duration = this.options.wDuration;

	let cmdef = this.data.dev.command.find(el => el.name.toLowerCase() == name.toLowerCase());
	if (cmdef) {
		if (!cmdef.mode.includes('w')) { //no set(write) mode for command
			return;
		}
		code = cmdef.code;
		let dur = cmdef.wDuration;
		if (dur) {
			duration = Number(dur);
		}
		let parDefArr = [];
		let parDef = cmdef.value;
		if (Array.isArray(parDef)) {
			parDefArr.push(...parDef);
		} else {
			parDefArr.push(parDef);
		}
		params = params.map((el, ind)  => {
			if (isNaN(el)) {
				// Not a number, see if there's a lookup we need to replace
				let sel = parDefArr[ind].item;
				if (Array.isArray(sel)) {
					let item = sel.find(it => {
						let strvals = it.name.split(',');
						strvals = strvals.map(e => e.trim().toUpperCase());
						let strval = strvals.find(e => e == parameters[ind].toUpperCase());
						if (strval) {
							return true;
						}
					})
					if (item) {
						return Number(item.value);
					}
				} else {
					// No array of mapping, just use the raw value
					return el;
				}
			} else {
				return el;
			}
		})
	}

	if (params.some(el => (el === undefined))) {
		return;
	}
	let commandStr = '';
	commandStr += code;
	commandStr += ':=';
	params.forEach((par) => {
		commandStr += par;
	})
	commandStr += '\r';

	let enc = {
		encodedStr: commandStr,
		encoded: Buffer.from(commandStr, 'ascii'),
		duration: duration
	}
	return enc;
}

SonifexD.prototype.getCommand = function(name, parameters) {
	let code = name;
	let duration = this.options.rDuration

	let cmdef = this.data.dev.command.find(el => el.name.toLowerCase() == name.toLowerCase());
	if (cmdef) {
		code = cmdef.code;
		let dur = cmdef.rDuration;
		if (dur) {
			duration = Number(dur);
		}
	}
	let commandStr = '';
	commandStr += code;
	commandStr += ':?';
	commandStr += '\r';
	let enc = {
		encodedStr: commandStr,
		encoded: Buffer.from(commandStr, 'ascii'),
		duration: duration
	}

	return enc;
}

/**
 * Decode response from device to friendly form
 * @param {Buffer} data - a data from splitter
 * @fires SonifexD#responseFromDevice
 */
SonifexD.prototype.decode = function (data) {
	let res = /^(\w+):(.*)\r\n?$/.exec(data.toString())
	if (!res) {
		return;
	}
	let command = res[1];
	let parama = res[2].split('_');

	parama = parama.map(par => par.trim());

/*	let start = data.indexOf(':');
	if (start == -1) { // not a valid vessage
		return;
	}
	let trimed;
	if (start >= 0) {
		trimed = data.subarray(start);
	}*/

	let result = {
		name: this.name,
		raw: data.toString(),
		rawParams: [...parama],
	}
	result['status'] = (command.toUpperCase() != 'ERR') ? 'OK': 'ERR';
	result['req'] = command;
	let valbuff = [...parama];
	let valarr = [...parama];
	result['value'] = (valarr.length == 1) ? valarr[0]: valarr;

	let cmdef = this.data.dev.command.find(el => ((el.code == command) || (el.responsecode == command)));
	if (!cmdef) { //No command def in XML';
		this.emitter.emit('responseFromDevice', result)
		return result;
	}
	result['req'] = cmdef['name'];

	let valDefArr = [];
	let valdef = cmdef.value;
	if (Array.isArray(valdef)) {
		valDefArr.push(...valdef);
	} else {
		valDefArr.push(valdef);
	}
	if (valbuff.length != valDefArr.length) { //ascii response
		let str = valbuff.toString('ascii');
		result['value'] = str.replaceAll('\x00', '')
	} else if (valDefArr.length == 1) { //single value
		let v = valbuff[0];
		result['value'] = v;
		if (valDefArr[0]) {
			if (valDefArr[0].item) {
				let sel = valDefArr[0].item;
				let item = sel.find(it =>  parseInt(it.value) == v);
				if (item) {
					let narr = item.name.split(',')
					result['value'] = narr[0].trim();
				}
			}
		}
	} else { // multiple values
		let valObj = {}
		valDefArr.forEach((el, ind) => {
			let vname = el.name? el.name: ind.toString();
			let v = valbuff[ind];
			valObj[vname] = v;
			if (Array.isArray(el.item)) {
				let item = el.item.find(it => parseInt(it.value) == v)
				if (item) {
					let narr = item.name.split(',')
					valObj[vname] = narr[0].trim();
				}
			}
		});
		result['value'] = valObj;
	}
	this.emitter.emit('responseFromDevice', result)
	return result;
}

module.exports = SonifexD;
