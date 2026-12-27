'use strict';

// Keep the official browser-driver launch process alive in this test session so
// Windows sandbox process cleanup does not terminate its browser child.
const { ChildProcess } = require('node:child_process');
ChildProcess.prototype.unref = function () { return this; };
