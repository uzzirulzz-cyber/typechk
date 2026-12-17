exports.decode = function decode(buffer, encoding) {
  return new TextDecoder(encoding).decode(buffer);
};

exports.getDecoder = function getDecoder(encoding) {
  let decoder;
  try {
    decoder = new TextDecoder(encoding);
  } catch {
    throw new Error(`Encoding not recognized: '${encoding}'`);
  }
  return {
    write(chunk) {
      return decoder.decode(chunk, { stream: true });
    },
    end() {
      return decoder.decode();
    },
  };
};

exports.encodingExists = function encodingExists(encoding) {
  try {
    new TextDecoder(encoding);
    return true;
  } catch {
    return false;
  }
};
