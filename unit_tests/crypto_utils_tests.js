        // Display version
        document.getElementById("version").textContent = CryptoUtils.VERSION || "1.1.0";
        
        // Shorthand reference to test constants from library
        const TestVector = CryptoUtils.crypto_utils_const,
            test_privkey = TestVector.test_privkey,
            test_address = TestVector.test_address,
            test_address_bech32 = TestVector.test_address_bech32,
            test_pubkey = TestVector.test_pubkey,
            test_pubkey_bech32 = TestVector.test_pubkey_bech32,
            test_pubkey_kaspa = TestVector.test_pubkey_kaspa,
            test_address_eth = TestVector.test_address_eth,
            test_bch_legacy_address = TestVector.test_bch_legacy_address,
            test_bch_cashaddr = TestVector.test_bch_cashaddr,
            b58_payload = "00b3ddf67ea6bc720cd2020107fc4aae81f518b04f";
        
        
        // Test framework
        const tests = [];
        let passed = 0,
            failed = 0;
        
        function test(name, fn) {
            tests.push({
                name,
                fn
            });
        }
        
        function assertEqual(actual, expected, msg) {
            if (actual !== expected) {
                throw new Error(msg + " Expected: " + expected + " Got: " + actual);
            }
        }
        
        function assertTrue(condition, msg) {
            if (!condition) {
                throw new Error(msg);
            }
        }
        
        // Helper to log errors to console with full details
        function logError(context, e) {
            console.group("❌ " + context + " Error");
            console.error("Message:", e.message || e);
            console.error("Full error:", e);
            if (e.stack) console.error("Stack:", e.stack);
            console.groupEnd();
        }
        
        function assertArrayEqual(actual, expected, msg) {
            if (actual.length !== expected.length) {
                throw new Error(msg + " Length mismatch: " + actual.length + " vs " + expected.length);
            }
            for (let i = 0; i < actual.length; i++) {
                if (actual[i] !== expected[i]) {
                    throw new Error(msg + " Mismatch at index " + i);
                }
            }
        }
        
        // ============================================================
        // BUILT-IN LIBRARY TESTS
        // ============================================================
        
        test("CryptoUtils.test_crypto_api: verify crypto API", () => {
            assertTrue(CryptoUtils.test_crypto_api() === true, "crypto API should be available");
        });
        
        test("CryptoUtils.test_bigint: verify BigInt support", () => {
            assertTrue(CryptoUtils.test_bigint() === true, "BigInt should be functional");
        });
        
        test("CryptoUtils.test_secp256k1: verify secp256k1 derivation", () => {
            assertTrue(CryptoUtils.test_secp256k1() === true, "secp256k1 derivation should work");
        });
        
        test("CryptoUtils.test_bech32: verify bech32 encoding", () => {
            assertTrue(CryptoUtils.test_bech32() === true, "bech32 encoding should work");
        });
        
        test("CryptoUtils.test_cashaddr: verify cashaddr encoding", () => {
            assertTrue(CryptoUtils.test_cashaddr() === true, "cashaddr encoding should work");
        });
        
        test("CryptoUtils.test_keccak256: verify keccak256/ETH address", () => {
            assertTrue(CryptoUtils.test_keccak256() === true, "keccak256 should work");
        });
        
        test("CryptoUtils.test_aes: verify AES encryption", () => {
            assertTrue(CryptoUtils.test_aes() === true, "AES encryption should work");
        });
        
        test("CryptoUtils.test_kaspa: verify Kaspa address encoding", () => {
            assertTrue(CryptoUtils.test_kaspa() === true, "Kaspa address encoding should work");
        });
        
        // ============================================================
        // UNIT TESTS
        // ============================================================
        
        // === Core Helpers Tests ===
        
        test("uint_8array: create typed array", () => {
            const result = CryptoUtils.uint_8array([1, 2, 3]);
            assertTrue(result instanceof Uint8Array, "Should be Uint8Array");
            assertEqual(result.length, 3, "Length should be 3");
        });
        
        test("buffer: encode string to UTF-8", () => {
            const result = CryptoUtils.buffer("hello");
            assertTrue(result instanceof Uint8Array, "Should be Uint8Array");
            assertEqual(result.length, 5, "Length should be 5");
        });
        
        test("unbuffer: decode UTF-8 to string", () => {
            const bytes = new Uint8Array([104, 101, 108, 108, 111]);
            const result = CryptoUtils.unbuffer(bytes);
            assertEqual(result, "hello", "Should decode to hello");
        });
        
        test("buf2hex: convert buffer to hex", () => {
            const result = CryptoUtils.buf2hex([222, 173, 190, 239]);
            assertEqual(result, "deadbeef", "Should be deadbeef");
        });
        
        test("is_hex: validate hex string", () => {
            assertTrue(CryptoUtils.is_hex("deadbeef"), "Valid hex");
            assertTrue(CryptoUtils.is_hex("DEADBEEF"), "Valid uppercase hex");
            assertTrue(!CryptoUtils.is_hex("ghij"), "Invalid hex");
            assertTrue(!CryptoUtils.is_hex(""), "Empty string");
        });
        
        test("str_pad: pad string with zeros", () => {
            const result = CryptoUtils.str_pad("abc", 6);
            assertEqual(result, "000abc", "Should pad to 6 chars");
        });
        
        test("dec_to_hex: convert decimal to hex", () => {
            assertEqual(CryptoUtils.dec_to_hex(255), "ff", "255 -> ff");
            assertEqual(CryptoUtils.dec_to_hex(16), "10", "16 -> 10");
            assertEqual(CryptoUtils.dec_to_hex(0), "0", "0 -> 0");
        });
        
        test("hex_to_dec: convert hex to BigInt", () => {
            assertEqual(CryptoUtils.hex_to_dec("ff"), 255n, "ff -> 255n");
            assertEqual(CryptoUtils.hex_to_dec("10"), 16n, "10 -> 16n");
        });
        
        test("hex_to_number_string: hex to decimal string", () => {
            assertEqual(CryptoUtils.hex_to_number_string("ff"), "255", "ff -> 255");
        });
        
        test("hex_to_number_string: multi-byte value", () => {
            assertEqual(CryptoUtils.hex_to_number_string("ffff"), "65535", "ffff -> 65535");
        });
        
        test("hex_to_int: hex to integer", () => {
            assertEqual(CryptoUtils.hex_to_int("ff"), 255, "ff -> 255");
            assertEqual(CryptoUtils.hex_to_int("00"), 0, "00 -> 0");
        });
        
        test("pad_binary: pad binary string", () => {
            assertEqual(CryptoUtils.pad_binary("1", 8), "00000001", "Pad to 8 bits");
            assertEqual(CryptoUtils.pad_binary("11111111", 8), "11111111", "Already 8 bits");
        });
        
        test("pad64: pad to 64 hex chars", () => {
            assertEqual(CryptoUtils.pad64(1n).length, 64, "Should be 64 chars");
            assertTrue(CryptoUtils.pad64(1n).endsWith("1"), "Should end with 1");
            assertTrue(CryptoUtils.pad64(1n).startsWith("0"), "Should start with 0");
        });
        
        test("concat_bytes: concatenate byte arrays", () => {
            const a = new Uint8Array([1, 2]);
            const b = new Uint8Array([3, 4]);
            const result = CryptoUtils.concat_bytes(a, b);
            assertEqual(result.length, 4, "Length should be 4");
            assertEqual(CryptoUtils.bytes_to_hex(result), "01020304", "Correct concatenation");
        });
        
        test("concat_bytes: multiple arrays", () => {
            const a = new Uint8Array([1]);
            const b = new Uint8Array([2]);
            const c = new Uint8Array([3]);
            const result = CryptoUtils.concat_bytes(a, b, c);
            assertEqual(result.length, 3, "Length should be 3");
        });
        
        test("encode_varint: small value (< 128)", () => {
            const result = CryptoUtils.encode_varint(100);
            assertEqual(result.length, 1, "Single byte");
            assertEqual(result[0], 100, "Correct value");
        });
        
        test("encode_varint: medium value (>= 128)", () => {
            const result = CryptoUtils.encode_varint(300);
            assertEqual(result.length, 2, "Two bytes for 300");
        });
        
        test("encode_varint: boundary value (127)", () => {
            const result = CryptoUtils.encode_varint(127);
            assertEqual(result.length, 1, "Single byte for 127");
            assertEqual(result[0], 127, "Correct value");
        });
        
        test("encode_varint: boundary value (128)", () => {
            const result = CryptoUtils.encode_varint(128);
            assertEqual(result.length, 2, "Two bytes for 128");
        });
        
        // === Hex/Bytes Conversion Tests ===
        
        test("hex_to_bytes: basic conversion", () => {
            const result = CryptoUtils.hex_to_bytes("deadbeef");
            assertEqual(result.length, 4, "4 bytes");
            assertEqual(result[0], 0xde, "First byte");
            assertEqual(result[3], 0xef, "Last byte");
        });
        
        test("hex_to_bytes: odd length padding", () => {
            const result = CryptoUtils.hex_to_bytes("abc");
            assertEqual(result.length, 2, "Pads odd length");
            assertEqual(result[0], 0x0a, "Padded first byte");
        });
        
        test("hex_to_bytes: empty string", () => {
            const result = CryptoUtils.hex_to_bytes("");
            assertEqual(result.length, 0, "Empty array");
        });
        
        test("bytes_to_hex: basic conversion", () => {
            const bytes = new Uint8Array([0xde, 0xad, 0xbe, 0xef]);
            assertEqual(CryptoUtils.bytes_to_hex(bytes), "deadbeef", "Correct hex");
        });
        
        test("bytes_to_hex: single byte", () => {
            const bytes = new Uint8Array([0x0f]);
            assertEqual(CryptoUtils.bytes_to_hex(bytes), "0f", "Padded single byte");
        });
        
        test("hex_to_bytes/bytes_to_hex: roundtrip", () => {
            const original = "deadbeef";
            const bytes = CryptoUtils.hex_to_bytes(original);
            const back = CryptoUtils.bytes_to_hex(bytes);
            assertEqual(back, original, "Roundtrip matches");
        });
        
        test("hex_to_number: convert to BigInt", () => {
            assertEqual(CryptoUtils.hex_to_number("ff"), 255n, "ff -> 255n");
            assertEqual(CryptoUtils.hex_to_number("0100"), 256n, "0100 -> 256n");
        });
        
        test("bytes_to_number: convert bytes to BigInt", () => {
            const bytes = new Uint8Array([0x01, 0x00]);
            assertEqual(CryptoUtils.bytes_to_number(bytes), 256n, "0x0100 -> 256n");
        });
        
        // === SJCL Bit Operations Tests ===
        
        test("to_bits: convert string to bits", () => {
            const bits = CryptoUtils.to_bits("hello");
            assertTrue(Array.isArray(bits), "Should return array");
        });
        
        test("hex_to_bits: convert hex to bits", () => {
            const bits = CryptoUtils.hex_to_bits("deadbeef");
            assertTrue(Array.isArray(bits), "Should return array");
        });
        
        test("from_bits: convert bits to hex", () => {
            const bits = CryptoUtils.hex_to_bits("deadbeef");
            const hex = CryptoUtils.from_bits(bits);
            assertEqual(hex, "deadbeef", "Roundtrip matches");
        });
        
        test("bit_length: correct length", () => {
            const bits = CryptoUtils.hex_to_bits("ff");
            assertEqual(CryptoUtils.bit_length(bits), 8, "1 byte = 8 bits");
        });
        
        test("bit_length: multi-byte", () => {
            const bits = CryptoUtils.hex_to_bits("ffff");
            assertEqual(CryptoUtils.bit_length(bits), 16, "2 bytes = 16 bits");
        });
        
        test("concat_array: concatenate bit arrays", () => {
            const a = CryptoUtils.hex_to_bits("dead");
            const b = CryptoUtils.hex_to_bits("beef");
            const result = CryptoUtils.concat_array(a, b);
            assertEqual(CryptoUtils.from_bits(result), "deadbeef", "Concatenated");
        });
        
        // === String Utilities Tests ===
        
        test("clean_string: normalize whitespace", () => {
            assertEqual(CryptoUtils.clean_string("  hello   world  "), "hello world", "Clean whitespace");
        });
        
        test("clean_string: tabs and newlines", () => {
            assertEqual(CryptoUtils.clean_string("hello\t\nworld"), "hello world", "Clean tabs/newlines");
        });
        
        test("split_words: split mnemonic", () => {
            const result = CryptoUtils.split_words("one two three");
            assertEqual(result.length, 3, "3 words");
            assertEqual(result[0], "one", "First word");
        });
        
        test("split_words: extra whitespace", () => {
            const result = CryptoUtils.split_words("  one   two  ");
            assertEqual(result.length, 2, "2 words after trim");
        });
        
        test("join_words: join mnemonic", () => {
            assertEqual(CryptoUtils.join_words(["one", "two", "three"]), "one two three", "Joined");
        });
        
        test("normalize_string: NFKD normalization", () => {
            const result = CryptoUtils.normalize_string("café");
            assertTrue(typeof result === "string", "Returns string");
        });
        
        // === Base Conversion Tests ===
        
        test("binary_string_to_word_array: convert binary", () => {
            const result = CryptoUtils.binary_string_to_word_array("11111111");
            assertTrue(Array.isArray(result), "Returns array");
        });
        
        test("byte_array_to_word_array: convert bytes", () => {
            const result = CryptoUtils.byte_array_to_word_array([255, 0]);
            assertTrue(Array.isArray(result), "Returns array");
        });
        
        test("byte_array_to_binary_string: convert to binary", () => {
            assertEqual(CryptoUtils.byte_array_to_binary_string([255]), "11111111", "255 -> 11111111");
            assertEqual(CryptoUtils.byte_array_to_binary_string([0]), "00000000", "0 -> 00000000");
        });
        
        test("hex_string_to_binary_string: convert hex to binary", () => {
            assertEqual(CryptoUtils.hex_string_to_binary_string("ff"), "11111111", "ff -> 11111111");
            assertEqual(CryptoUtils.hex_string_to_binary_string("00"), "00000000", "00 -> 00000000");
        });
        
        // === Base58 Tests ===
        
        test("b58enc/b58dec: roundtrip", () => {
            const original = "deadbeef";
            const encoded = CryptoUtils.b58enc(original, "hex");
            const decoded = CryptoUtils.b58dec(encoded, "hex");
            assertEqual(decoded, original, "Roundtrip matches");
        });
        
        test("b58enc: leading zeros preserved", () => {
            const encoded = CryptoUtils.b58enc("0000deadbeef");
            assertTrue(encoded.startsWith("11"), "Leading zeros become 1s");
        });
        
        test("b58enc_uint_array: encode Uint8Array", () => {
            const bytes = new Uint8Array([0xde, 0xad, 0xbe, 0xef]);
            const encoded = CryptoUtils.b58enc_uint_array(bytes);
            assertTrue(typeof encoded === "string", "Returns string");
        });
        
        test("b58dec_uint_array: decode to Uint8Array", () => {
            const encoded = CryptoUtils.b58enc("deadbeef");
            const decoded = CryptoUtils.b58dec_uint_array(encoded);
            assertTrue(decoded instanceof Uint8Array, "Returns Uint8Array");
        });
        
        test("b58check_encode: Bitcoin address test vector", () => {
            const result = CryptoUtils.b58check_encode(b58_payload);
            assertEqual(result, test_address, "Known address");
        });
        
        test("b58check_decode: verify checksum", () => {
            const decoded = CryptoUtils.b58check_decode(test_address);
            assertEqual(decoded, b58_payload, "Decode correctly");
        });
        
        test("b58check_encode/decode: roundtrip", () => {
            const encoded = CryptoUtils.b58check_encode(b58_payload);
            const decoded = CryptoUtils.b58check_decode(encoded);
            assertEqual(decoded, b58_payload, "Roundtrip matches");
        });
        
        // === Bech32 Tests ===
        
        test("bech32_decode: decode valid address", () => {
            const result = CryptoUtils.bech32_decode(test_address_bech32);
            assertEqual(result.hrp, "bc", "HRP should be bc");
            assertEqual(result.data[0], 0, "Witness version 0");
        });
        
        test("bech32_decode: invalid returns null", () => {
            const result = CryptoUtils.bech32_decode("bc1invalid");
            assertEqual(result, null, "Should return null");
        });
        
        test("bech32_decode: Litecoin address", () => {
            const result = CryptoUtils.bech32_decode("ltc1qc64rhsxzmnre94nw4spn6866gqhmcpp05suu3c");
            assertEqual(result.hrp, "ltc", "HRP should be ltc");
        });
        
        test("bech32_encode/decode: roundtrip", () => {
            const original = test_address_bech32;
            const decoded = CryptoUtils.bech32_decode(original);
            const encoded = CryptoUtils.bech32_encode("bc", decoded.data);
            assertEqual(encoded, original, "Roundtrip matches");
        });
        
        test("to_words/from_words: roundtrip", () => {
            const original = [0, 1, 2, 3, 255];
            const words = CryptoUtils.to_words(original);
            const back = CryptoUtils.from_words(words);
            assertArrayEqual(back, original, "Roundtrip matches");
        });
        
        test("convert_bits: 8 to 5 bits", () => {
            const data = [0xff];
            const result = CryptoUtils.convert_bits(data, 8, 5, true);
            assertTrue(Array.isArray(result), "Returns array");
        });
        
        test("bech32m_decode: Taproot vector", () => {
            const taproot = "bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0";
            const decoded = CryptoUtils.bech32_decode(taproot);
            assertEqual(decoded.encoding, "bech32m", "Should detect bech32m");
            assertEqual(decoded.data[0], 1, "Witness version 1");
        });
        
        test("pub_to_address_bech32: generate native segwit", () => {
            const address = CryptoUtils.pub_to_address_bech32("bc", test_pubkey_bech32);
            assertEqual(address, test_address_bech32, "Known address");
        });
        
        test("pub_to_address_bech32: Litecoin", () => {
            const address = CryptoUtils.pub_to_address_bech32("ltc", test_pubkey);
            assertTrue(address.startsWith("ltc1q"), "Litecoin segwit prefix");
        });
        
        // === Kaspa Bech32 Tests (8-character checksum variant) ===
        
        test("kaspa_polymod: basic computation", () => {
            // Test with simple data array
            const result = CryptoUtils.kaspa_polymod([0, 1, 2, 3, 4]);
            assertTrue(typeof result === "number", "Returns number");
            assertTrue(result >= 0, "Non-negative result");
        });
        
        test("kaspa_polymod: empty array returns 0", () => {
            // c1 starts at 1, then c1 ^= 1 at end = 0
            const result = CryptoUtils.kaspa_polymod([]);
            assertEqual(result, 0, "Empty array returns 0 after final XOR");
        });
        
        test("kaspa_create_checksum: returns 8 values", () => {
            const testData = [0, 1, 2, 3, 4, 5, 6, 7];
            const checksum = CryptoUtils.kaspa_create_checksum("kaspa", testData);
            assertEqual(checksum.length, 8, "Checksum has 8 values");
            checksum.forEach(v => {
                assertTrue(v >= 0 && v < 32, "Each value in bech32 range");
            });
        });
        
        test("pub_to_kaspa_address: generate valid address", () => {
            const address = CryptoUtils.pub_to_kaspa_address(test_pubkey_kaspa);
            assertTrue(address.startsWith("kaspa:q"), "Starts with kaspa:q");
            assertEqual(address.length, 67, "Kaspa address length (kaspa: prefix + 61 bech32 chars)");
        });
        
        test("pub_to_kaspa_address: known test vector", () => {
            const address = CryptoUtils.pub_to_kaspa_address(test_pubkey_kaspa);
            assertEqual(address, TestVector.test_address_kaspa, "Known Kaspa address matches");
        });
        
        test("pub_to_kaspa_address: different pubkeys produce different addresses", () => {
            const addr1 = CryptoUtils.pub_to_kaspa_address(test_pubkey_kaspa);
            const addr2 = CryptoUtils.pub_to_kaspa_address(test_pubkey);
            assertTrue(addr1 !== addr2, "Different pubkeys give different addresses");
        });
        
        test("pub_to_kaspa_address: x-only extraction", () => {
            // Kaspa uses x-only pubkey (strips the 02/03 prefix)
            const compressedPub = "02" + "0".repeat(64);
            const address = CryptoUtils.pub_to_kaspa_address(compressedPub);
            assertTrue(address.startsWith("kaspa:q"), "Handles 02 prefix");
        
            const compressedPub2 = "03" + "0".repeat(64);
            const address2 = CryptoUtils.pub_to_kaspa_address(compressedPub2);
            assertEqual(address, address2, "02 and 03 prefixed same x-coord give same address");
        });
        
        // === Elliptic Curve Tests ===
        
        test("mod: positive modulo", () => {
            assertEqual(CryptoUtils.mod(10n, 3n), 1n, "10 mod 3 = 1");
            assertEqual(CryptoUtils.mod(-1n, 3n), 2n, "Negative handled");
        });
        
        test("mod: large numbers", () => {
            const P = CryptoUtils.CURVE.P;
            assertEqual(CryptoUtils.mod(P + 1n, P), 1n, "P+1 mod P = 1");
        });
        
        test("invert: modular inverse", () => {
            const P = CryptoUtils.CURVE.P;
            const a = 12345n;
            const inv = CryptoUtils.invert(a, P);
            assertEqual(CryptoUtils.mod(a * inv, P), 1n, "a * inv(a) = 1 mod P");
        });
        
        test("egcd: extended euclidean algorithm", () => {
            const [gcd, x, y] = CryptoUtils.egcd(30n, 20n);
            assertEqual(gcd, 10n, "GCD of 30, 20 is 10");
        });
        
        test("pow_mod: modular exponentiation", () => {
            const result = CryptoUtils.pow_mod(2n, 10n, 1000n);
            assertEqual(result, 24n, "2^10 mod 1000 = 24");
        });
        
        test("pow_mod: large exponent", () => {
            const result = CryptoUtils.pow_mod(2n, 256n, 1000000n);
            assertTrue(typeof result === "bigint", "Returns bigint");
        });
        
        test("sqrt_mod: modular square root", () => {
            const P = CryptoUtils.CURVE.P;
            const x = 4n;
            const sqrt = CryptoUtils.sqrt_mod(x);
            assertEqual(CryptoUtils.mod(sqrt * sqrt, P), x, "sqrt^2 = x");
        });
        
        test("weierstrass: curve equation", () => {
            const result = CryptoUtils.weierstrass(1n);
            assertTrue(typeof result === "bigint", "Returns bigint");
        });
        
        test("get_publickey: derive from private key (compressed)", () => {
            const pubkey = CryptoUtils.get_publickey(test_privkey);
            assertEqual(pubkey, test_pubkey, "Known G point");
        });
        
        test("get_publickey: key 2", () => {
            const privkey = test_privkey;
            const pubkey = CryptoUtils.get_publickey(privkey);
            assertEqual(pubkey, test_pubkey, "Known 2G point");
        });
        
        test("get_publickey: uncompressed", () => {
            const pubkey = CryptoUtils.get_publickey(test_privkey, false);
            assertTrue(pubkey.startsWith("04"), "Uncompressed starts with 04");
            assertEqual(pubkey.length, 130, "65 bytes = 130 hex");
        });
        
        test("expand_pub: decompress public key", () => {
            const expanded = CryptoUtils.expand_pub(test_pubkey);
            assertTrue(expanded.startsWith("04"), "Should start with 04");
            assertEqual(expanded.length, 130, "Should be 65 bytes");
        });
        
        test("expand_pub: already uncompressed", () => {
            const uncompressed = CryptoUtils.get_publickey(test_privkey, false);
            const expanded = CryptoUtils.expand_pub(uncompressed);
            assertEqual(expanded, uncompressed, "Returns same");
        });
        
        test("priv_to_pub: alias for get_publickey", () => {
            const pubkey = CryptoUtils.priv_to_pub(test_privkey);
            assertEqual(pubkey, test_pubkey, "Same as get_publickey");
        });
        
        test("normalize_privatekey: hex string", () => {
            const key = CryptoUtils.normalize_privatekey("ff");
            assertEqual(key, 255n, "Normalize hex to BigInt");
        });
        
        test("normalize_privatekey: BigInt", () => {
            const key = CryptoUtils.normalize_privatekey(255n);
            assertEqual(key, 255n, "Pass through BigInt");
        });
        
        // === Hash Tests ===
        
        test("hmacsha: NIST 'abc' vector (SHA256)", () => {
            const bits = CryptoUtils.to_bits("abc");
            const hash = CryptoUtils.hmacsha(bits, "sha256");
            assertEqual(hash, "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", "NIST abc vector");
        });
        
        test("hmacsha: SHA256 of hex input", () => {
            const hash = CryptoUtils.hmacsha("68656c6c6f", "sha256", "hex");
            assertEqual(hash, "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824", "Known SHA256");
        });
        
        test("hmacsha: empty string", () => {
            const hash = CryptoUtils.hmacsha("", "sha256", "hex");
            assertEqual(hash, "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855", "Empty SHA256");
        });
        
        test("hash160: SHA256 + RIPEMD160", () => {
            const hash = CryptoUtils.hash160(test_pubkey);
            assertEqual(hash, "b3ddf67ea6bc720cd2020107fc4aae81f518b04f", "Known hash160");
        });
        
        test("keccak_256: Ethereum hashing", () => {
            const input = CryptoUtils.hex_to_bytes("68656c6c6f");
            const hash = CryptoUtils.keccak_256(input);
            assertEqual(hash.length, 64, "32 bytes hex output");
        });
        
        test("keccak_256: empty input", () => {
            const hash = CryptoUtils.keccak_256(new Uint8Array(0));
            assertEqual(hash.length, 64, "32 bytes for empty input");
        });
        
        test("sha_sub: substring of hash", () => {
            const bits = CryptoUtils.hex_to_bits("68656c6c6f");
            const hash = CryptoUtils.sha_sub(bits, 16);
            assertEqual(hash.length, 16, "Returns 16 chars");
        });
        
        test("hmac_bits: HMAC computation", () => {
            const result = CryptoUtils.hmac_bits("deadbeef", CryptoUtils.to_bits("key"), "hex");
            assertEqual(result.length, 128, "SHA512 HMAC is 64 bytes = 128 hex");
        });

        test("md5: RFC 1321 test suite", () => {
            const vectors = [
                ["", "d41d8cd98f00b204e9800998ecf8427e"],
                ["a", "0cc175b9c0f1b6a831c399e269772661"],
                ["abc", "900150983cd24fb0d6963f7d28e17f72"],
                ["message digest", "f96b697d7cb7938d525a2f31aaf161d0"],
                ["abcdefghijklmnopqrstuvwxyz", "c3fcd3d76192e4007dfb496cca67e13b"],
                ["ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789", "d174ab98d277d9f5a5611c2c9f419d9f"],
                ["1234567890".repeat(8), "57edf4a22be3c955ac49da2e2107b67a"]
            ];
            vectors.forEach(([input, expected]) => {
                assertEqual(CryptoUtils.md5(input), expected, "RFC 1321 '" + input + "'");
            });
        });

        test("md5: padding block boundaries", () => {
            const vectors = [
                [55, "ef1772b6dff9a122358552954ad0df65"],
                [56, "3b0c8ac703f828b04c6c197006d17218"],
                [63, "b06521f39153d618550606be297466d5"],
                [64, "014842d480b571495a4a0363793f7367"],
                [65, "c743a45e0d2e6a95cb859adae0248435"]
            ];
            vectors.forEach(([len, expected]) => {
                assertEqual(CryptoUtils.md5("a".repeat(len)), expected, len + " bytes");
            });
        });

        test("md5: UTF-8 input matches PHP md5()", () => {
            assertEqual(CryptoUtils.md5("€uro 🚀"), "7a861acc7ade2a1e6dd3516ac741805d", "Multi-byte UTF-8");
        });

        // === Address Generation Tests ===
        
        test("pub_to_address: legacy Bitcoin address", () => {
            const address = CryptoUtils.pub_to_address("00", test_pubkey);
            assertEqual(address, test_address, "Known address");
        });
        
        test("pub_to_address: Litecoin legacy", () => {
            const address = CryptoUtils.pub_to_address("30", test_pubkey);
            assertTrue(address.startsWith("L"), "Litecoin starts with L");
        });
        
        test("pub_to_address: Dogecoin", () => {
            const address = CryptoUtils.pub_to_address("1e", test_pubkey);
            assertTrue(address.startsWith("D"), "Dogecoin starts with D");
        });
        
        test("hash160_to_address: from hash", () => {
            const hash = "b3ddf67ea6bc720cd2020107fc4aae81f518b04f";
            const address = CryptoUtils.hash160_to_address("00", hash);
            assertEqual(address, test_address, "Same as pub_to_address");
        });
        
        test("pub_to_eth_address: Ethereum address", () => {
            const pubkey = CryptoUtils.get_publickey(test_privkey, false);
            const address = CryptoUtils.pub_to_eth_address(pubkey);
            assertTrue(address.startsWith("0x"), "Should start with 0x");
            assertEqual(address.length, 42, "Should be 42 chars");
        });
        
        test("pub_to_eth_address: known test vector", () => {
            const address = CryptoUtils.pub_to_eth_address(TestVector.test_pubkey_eth);
            assertEqual(address, test_address_eth, "Known ETH address");
        });
        
        test("to_checksum_address: EIP-55", () => {
            const address = test_address_eth;
            const checksummed = CryptoUtils.to_checksum_address(address);
            assertEqual(checksummed, address, "Known checksum");
        });
        
        test("to_checksum_address: all lowercase", () => {
            const address = "0xfb6916095ca1df60bb79ce92ce3ea74c37c5d359";
            const checksummed = CryptoUtils.to_checksum_address(address);
            assertTrue(checksummed.startsWith("0x"), "Starts with 0x");
            assertTrue(/[A-F]/.test(checksummed), "Contains uppercase");
        });
        
        // === Bitcoin Cash Tests ===
        
        test("pub_to_cashaddr: Bitcoin Cash address", () => {
            const legacyAddress = test_bch_legacy_address;
            const address = CryptoUtils.pub_to_cashaddr(legacyAddress);
            assertTrue(typeof address === "string" && address.length > 0, "Should return address");
        });
        
        test("pub_to_cashaddr: known test vector", () => {
            const legacyAddress = test_bch_legacy_address;
            const address = CryptoUtils.pub_to_cashaddr(legacyAddress);
            assertEqual(address, test_bch_cashaddr, "Known cashaddr");
        });
        
        test("bch_legacy: CashAddr to legacy", () => {
            const cashaddr = test_bch_cashaddr;
            const legacy = CryptoUtils.bch_legacy(cashaddr);
            assertTrue(legacy.startsWith("1"), "Should return legacy address");
        });
        
        // === WIF Tests ===
        
        test("privkey_wif: Bitcoin mainnet compressed", () => {
            const wif = CryptoUtils.privkey_wif("80", test_privkey, true);
            assertEqual(wif, "L27rKoVgW4dYc1BxhD1X7jp9ixPGwnn3E2eggznmpYcuktDYPKaH", "Known WIF");
        });
        
        test("privkey_wif: Bitcoin mainnet uncompressed", () => {
            const wif = CryptoUtils.privkey_wif("80", test_privkey, false);
            assertTrue(wif.startsWith("5"), "Uncompressed WIF starts with 5");
        });
        
        test("privkey_wif: Litecoin", () => {
            const wif = CryptoUtils.privkey_wif("b0", test_privkey, true);
            assertTrue(wif.startsWith("T"), "Litecoin WIF starts with T");
        });
        
        // === AES Tests ===
        
        test("aes_enc/aes_dec: roundtrip", () => {
            const plaintext = "Hello, World!";
            const key = btoa("1234567890123456");
            const encrypted = CryptoUtils.aes_enc(plaintext, key);
            const decrypted = CryptoUtils.aes_dec(encrypted, key);
            assertEqual(decrypted, plaintext, "Roundtrip matches");
        });
        
        test("aes_enc: random IV", () => {
            const plaintext = "test";
            const key = btoa("1234567890123456");
            const enc1 = CryptoUtils.aes_enc(plaintext, key);
            const enc2 = CryptoUtils.aes_enc(plaintext, key);
            assertTrue(enc1 !== enc2, "Different ciphertexts");
        });
        
        test("aes_enc/aes_dec: unicode", () => {
            const plaintext = "こんにちは🔐";
            const key = btoa("1234567890123456");
            const encrypted = CryptoUtils.aes_enc(plaintext, key);
            const decrypted = CryptoUtils.aes_dec(encrypted, key);
            assertEqual(decrypted, plaintext, "Unicode roundtrip");
        });
        
        // === Passkey Seed Encryption Tests ===
        
        const pk_prf = new Uint8Array(32).map((_, i) => i + 1),
            pk_payload = btoa(JSON.stringify({
                "pid": "abcd1234",
                "pob": btoa(JSON.stringify(["abandon", "ability", "able"]))
            }));
        
        test("pk_key: 32 byte PRF output gives a 256-bit base64 key", () => {
            const key = CryptoUtils.pk_key(pk_prf);
            assertEqual(atob(key).length, 32, "Key length");
        });
        
        test("pk_key: rejects missing and wrong length input", () => {
            assertEqual(CryptoUtils.pk_key(false), false, "false");
            assertEqual(CryptoUtils.pk_key(0), false, "zero");
            assertEqual(CryptoUtils.pk_key(new Uint8Array(31)), false, "31 bytes");
            assertEqual(CryptoUtils.pk_key(new Uint8Array(33)), false, "33 bytes");
        });
        
        test("pk_new_dek: 256-bit base64, different every call", () => {
            const a = CryptoUtils.pk_new_dek(),
                b = CryptoUtils.pk_new_dek();
            assertEqual(atob(a).length, 32, "Length");
            assertTrue(a !== b, "Unique");
        });
        
        test("pk_wrap/pk_unwrap: roundtrip returns the data key", () => {
            const dek = CryptoUtils.pk_new_dek(),
                wk = CryptoUtils.pk_wrap(dek, pk_prf);
            assertTrue(wk !== dek, "Wrapped differs from plain");
            assertEqual(CryptoUtils.pk_unwrap({
                wk
            }, pk_prf), dek, "Unwrapped matches");
        });
        
        test("pk_unwrap: a different PRF output fails", () => {
            const dek = CryptoUtils.pk_new_dek(),
                wk = CryptoUtils.pk_wrap(dek, pk_prf),
                other = pk_prf.slice();
            other[0] ^= 1;
            assertEqual(CryptoUtils.pk_unwrap({
                wk
            }, other), false, "One flipped bit");
        });
        
        test("pk_unwrap: tampered or malformed input fails", () => {
            const dek = CryptoUtils.pk_new_dek(),
                wk = CryptoUtils.pk_wrap(dek, pk_prf),
                raw = atob(wk),
                tampered = btoa(raw.slice(0, -1) + String.fromCharCode(raw.charCodeAt(raw.length - 1) ^ 1));
            assertEqual(CryptoUtils.pk_unwrap({
                "wk": tampered
            }, pk_prf), false, "Tampered");
            assertEqual(CryptoUtils.pk_unwrap({}, pk_prf), false, "No wk");
            assertEqual(CryptoUtils.pk_unwrap(null, pk_prf), false, "No object");
            assertEqual(CryptoUtils.pk_unwrap({
                wk
            }, new Uint8Array(8)), false, "Bad PRF length");
        });
        
        test("pk_wrap: refuses missing data key or bad PRF", () => {
            assertEqual(CryptoUtils.pk_wrap("", pk_prf), false, "No dek");
            assertEqual(CryptoUtils.pk_wrap(CryptoUtils.pk_new_dek(), 0), false, "No PRF");
        });
        
        test("pk_seal: plain id and ciphertext, no version or passkey marker", () => {
            const sealed = CryptoUtils.pk_seal(pk_payload, "abcd1234", CryptoUtils.pk_new_dek());
            assertEqual(sealed.id, "abcd1234", "Seed id");
            assertEqual(typeof sealed.dat, "string", "Ciphertext");
            assertTrue(!("v" in sealed) && !("pk" in sealed), "No v or pk field");
            assertTrue(sealed.dat.indexOf(pk_payload) === -1, "Payload not in the clear");
        });
        
        test("pk_seal: different ciphertext every call", () => {
            const dek = CryptoUtils.pk_new_dek();
            assertTrue(CryptoUtils.pk_seal(pk_payload, "abcd1234", dek).dat !== CryptoUtils.pk_seal(pk_payload, "abcd1234", dek).dat, "Random IV");
        });
        
        test("pk_seal: refuses missing input", () => {
            const dek = CryptoUtils.pk_new_dek();
            assertEqual(CryptoUtils.pk_seal("", "abcd1234", dek), false, "No payload");
            assertEqual(CryptoUtils.pk_seal(pk_payload, "", dek), false, "No id");
            assertEqual(CryptoUtils.pk_seal(pk_payload, "abcd1234", ""), false, "No dek");
        });
        
        test("pk_seal/pk_decrypt: roundtrip returns payload and seed id", () => {
            const dek = CryptoUtils.pk_new_dek(),
                result = CryptoUtils.pk_decrypt(CryptoUtils.pk_seal(pk_payload, "abcd1234", dek), dek);
            assertEqual(result.dat, pk_payload, "Payload");
            assertEqual(result.id, "abcd1234", "Seed id from payload");
        });
        
        test("pk_decrypt: wrong data key fails", () => {
            const sealed = CryptoUtils.pk_seal(pk_payload, "abcd1234", CryptoUtils.pk_new_dek());
            assertEqual(CryptoUtils.pk_decrypt(sealed, CryptoUtils.pk_new_dek()), false, "Other key");
        });
        
        test("pk_decrypt: malformed input fails", () => {
            const dek = CryptoUtils.pk_new_dek(),
                sealed = CryptoUtils.pk_seal(pk_payload, "abcd1234", dek),
                no_pid = CryptoUtils.pk_seal(btoa(JSON.stringify({
                    "pob": "x"
                })), "abcd1234", dek),
                not_json = CryptoUtils.pk_seal(btoa("not json"), "abcd1234", dek);
            assertEqual(CryptoUtils.pk_decrypt(null, dek), false, "No object");
            assertEqual(CryptoUtils.pk_decrypt(sealed, ""), false, "No key");
            assertEqual(CryptoUtils.pk_decrypt({
                "id": "abcd1234"
            }, dek), false, "No ciphertext");
            assertEqual(CryptoUtils.pk_decrypt(no_pid, dek), false, "Payload without pid");
            assertEqual(CryptoUtils.pk_decrypt(not_json, dek), false, "Payload not JSON");
        });
        
        test("pk_*: whole chain, PRF output to seed payload", () => {
            const dek = CryptoUtils.pk_new_dek(),
                pk = {
                    "wk": CryptoUtils.pk_wrap(dek, pk_prf)
                },
                sealed = CryptoUtils.pk_seal(pk_payload, "abcd1234", dek),
                unwrapped = CryptoUtils.pk_unwrap(pk, pk_prf);
            assertEqual(CryptoUtils.pk_decrypt(sealed, unwrapped).dat, pk_payload, "Seed recovered");
        });
        
        // === Script Hash Tests ===
        
        test("address_to_scripthash: bech32 P2WPKH", () => {
            const result = CryptoUtils.address_to_scripthash(test_address_bech32);
            assertTrue(result.script_pub_key.startsWith("0014"), "P2WPKH script");
            assertEqual(result.hash.length, 64, "32 bytes hex");
        });
        
        test("address_to_scripthash: legacy P2PKH", () => {
            const result = CryptoUtils.address_to_scripthash(test_address);
            assertTrue(result.script_pub_key.startsWith("76a914"), "P2PKH prefix");
            assertTrue(result.script_pub_key.endsWith("88ac"), "P2PKH suffix");
        });
        
        test("address_to_scripthash: Taproot", () => {
            const result = CryptoUtils.address_to_scripthash("bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0");
            assertTrue(result.script_pub_key.startsWith("5120"), "Taproot script");
        });
        
        test("address_to_scripthash: P2SH", () => {
            const result = CryptoUtils.address_to_scripthash("3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy");
            assertTrue(result.script_pub_key.startsWith("a914"), "P2SH prefix");
        });
        
        // === Blake2b Tests ===
        
        test("blake2b: RFC 7693 test vector (abc, 64 bytes)", () => {
            const input = new Uint8Array([0x61, 0x62, 0x63]);
            const hash = CryptoUtils.blake2b(input, 64);
            assertEqual(CryptoUtils.bytes_to_hex(hash), "ba80a53f981c4d0d6a2797b69f12f6e94c212f14685ac4b74b12bb6fdbffa2d17d87c5392aab792dc252d5de4533cc9518d38aa8dbf1925ab92386edd4009923", "RFC 7693 abc vector");
        });
        
        test("blake2b: 32-byte output (abc)", () => {
            const input = new Uint8Array([0x61, 0x62, 0x63]);
            const hash = CryptoUtils.blake2b(input, 32);
            assertEqual(CryptoUtils.bytes_to_hex(hash), "bddd813c634239723171ef3fee98579b94964e3bb1cb3e427262c8c068d52319", "Known blake2b-256 of abc");
        });
        
        test("blake2b: default output is 32 bytes", () => {
            const input = new Uint8Array([0x61, 0x62, 0x63]);
            const hash_default = CryptoUtils.blake2b(input);
            const hash_32 = CryptoUtils.blake2b(input, 32);
            assertEqual(CryptoUtils.bytes_to_hex(hash_default), CryptoUtils.bytes_to_hex(hash_32), "Default matches explicit 32");
        });
        
        test("blake2b: 5-byte output (Nano checksum size)", () => {
            const input = new Uint8Array([0x61, 0x62, 0x63]);
            const hash = CryptoUtils.blake2b(input, 5);
            assertEqual(hash.length, 5, "Outputs 5 bytes");
            assertTrue(hash instanceof Uint8Array, "Returns Uint8Array");
        });
        
        test("blake2b: empty input", () => {
            const hash = CryptoUtils.blake2b(new Uint8Array(0), 32);
            assertEqual(hash.length, 32, "32 bytes for empty input");
            assertEqual(CryptoUtils.bytes_to_hex(hash), "0e5751c026e543b2e8ab2eb06099daa1d1e5df47778f7787faab45cdf12fe3a8", "Known blake2b-256 of empty");
        });
        
        test("blake2b: single block (< 128 bytes)", () => {
            const input = CryptoUtils.hex_to_bytes("deadbeef");
            const hash = CryptoUtils.blake2b(input, 32);
            assertEqual(hash.length, 32, "32 bytes output");
            assertTrue(CryptoUtils.bytes_to_hex(hash).length === 64, "64 hex chars");
        });
        
        test("blake2b: multi-block (> 128 bytes)", () => {
            const input = new Uint8Array(256);
            for (let i = 0; i < 256; i++) input[i] = i & 0xff;
            const hash = CryptoUtils.blake2b(input, 64);
            assertEqual(hash.length, 64, "64 bytes output");
        });
        
        test("blake2b: deterministic", () => {
            const input = CryptoUtils.hex_to_bytes("cafebabe");
            const h1 = CryptoUtils.bytes_to_hex(CryptoUtils.blake2b(input, 32));
            const h2 = CryptoUtils.bytes_to_hex(CryptoUtils.blake2b(input, 32));
            assertEqual(h1, h2, "Same input produces same output");
        });
        
        // === Ed25519 Public Key Tests ===
        
        test("ed25519_pubkey: returns 32-byte hex", () => {
            const privkey = "0000000000000000000000000000000000000000000000000000000000000001";
            const pubkey = CryptoUtils.ed25519_pubkey(privkey);
            assertEqual(pubkey.length, 64, "32 bytes = 64 hex chars");
        });
        
        test("ed25519_pubkey: deterministic", () => {
            const privkey = "9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60";
            const pub1 = CryptoUtils.ed25519_pubkey(privkey);
            const pub2 = CryptoUtils.ed25519_pubkey(privkey);
            assertEqual(pub1, pub2, "Same key each time");
        });
        
        test("ed25519_pubkey: different keys produce different pubkeys", () => {
            const key1 = "0000000000000000000000000000000000000000000000000000000000000001";
            const key2 = "0000000000000000000000000000000000000000000000000000000000000002";
            const pub1 = CryptoUtils.ed25519_pubkey(key1);
            const pub2 = CryptoUtils.ed25519_pubkey(key2);
            assertTrue(pub1 !== pub2, "Different keys give different pubkeys");
        });
        
        test("nano_ed25519_pubkey: returns 32-byte hex", () => {
            const privkey = "0000000000000000000000000000000000000000000000000000000000000001";
            const pubkey = CryptoUtils.nano_ed25519_pubkey(privkey);
            assertEqual(pubkey.length, 64, "32 bytes = 64 hex chars");
        });
        
        test("nano_ed25519_pubkey: differs from standard ed25519", () => {
            const privkey = "0000000000000000000000000000000000000000000000000000000000000001";
            const standard = CryptoUtils.ed25519_pubkey(privkey);
            const nano = CryptoUtils.nano_ed25519_pubkey(privkey);
            assertTrue(standard !== nano, "Blake2b-512 vs SHA-512 produce different pubkeys");
        });
        
        // === Nano Address Tests ===
        
        test("to_nano_address: known test vector", () => {
            // From nanocurrency-web test: seed index 0
            const pubkey = CryptoUtils.nano_ed25519_pubkey("9eac269fb28cbeab3c7cd77b60daa4590e1316b6e9a71e5e58dfeaa40d9ebc15");
            const address = CryptoUtils.to_nano_address(pubkey);
            assertTrue(address.startsWith("nano_"), "Starts with nano_");
        });
        
        test("to_nano_address: correct format", () => {
            const pubkey = "0000000000000000000000000000000000000000000000000000000000000001";
            const address = CryptoUtils.to_nano_address(pubkey);
            assertTrue(address.startsWith("nano_"), "Starts with nano_");
            assertEqual(address.length, 65, "nano_ prefix (5) + 52 body + 8 checksum = 65 chars");
        });
        
        test("to_nano_address: different pubkeys produce different addresses", () => {
            const addr1 = CryptoUtils.to_nano_address("0000000000000000000000000000000000000000000000000000000000000001");
            const addr2 = CryptoUtils.to_nano_address("0000000000000000000000000000000000000000000000000000000000000002");
            assertTrue(addr1 !== addr2, "Different pubkeys give different addresses");
        });
        
        // === Nano Unit Conversion Tests ===
        
        test("nano_to_raw: 1 NANO = 10^30 RAW", () => {
            assertEqual(CryptoUtils.nano_to_raw("1"), "1000000000000000000000000000000", "1 NANO");
        });
        
        test("nano_to_raw: fractional amount", () => {
            assertEqual(CryptoUtils.nano_to_raw("0.001"), "1000000000000000000000000000", "0.001 NANO");
        });
        
        test("nano_to_raw: large amount", () => {
            assertEqual(CryptoUtils.nano_to_raw("133.7"), "133700000000000000000000000000000", "133.7 NANO");
        });
        
        test("nano_to_raw: small fraction", () => {
            assertEqual(CryptoUtils.nano_to_raw("0.000001"), "1000000000000000000000000", "0.000001 NANO");
        });
        
        test("nano_to_raw: integer as string", () => {
            assertEqual(CryptoUtils.nano_to_raw("100"), "100000000000000000000000000000000", "100 NANO");
        });
        
        // === Nimiq Address Tests ===
        
        test("to_nimiq_address: correct format", () => {
            const raw_hex = "0000000000000000000000000000000000000000";
            const address = to_nimiq_address(raw_hex);
            assertTrue(address.startsWith("NQ"), "Starts with NQ");
            assertEqual(address.length, 36, "NQ + 2 checksum + 32 base32 = 36 chars");
        });
        
        test("to_nimiq_address: different inputs produce different addresses", () => {
            const addr1 = to_nimiq_address("0000000000000000000000000000000000000001");
            const addr2 = to_nimiq_address("0000000000000000000000000000000000000002");
            assertTrue(addr1 !== addr2, "Different hashes give different addresses");
        });
        
        test("to_nimiq_address: IBAN checksum is 2 digits", () => {
            const address = to_nimiq_address("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
            const checksum = address.slice(2, 4);
            assertTrue(/^\d{2}$/.test(checksum), "Checksum is 2 digits: " + checksum);
        });
        
        test("ed25519 → nimiq address: full pipeline", () => {
            // Test the full: privkey → ed25519_pubkey → blake2b → to_nimiq_address pipeline
            const privkey = "0000000000000000000000000000000000000000000000000000000000000001";
            const pubkey = CryptoUtils.ed25519_pubkey(privkey);
            const hash = CryptoUtils.blake2b(CryptoUtils.hex_to_bytes(pubkey));
            const raw_address = CryptoUtils.bytes_to_hex(hash).slice(0, 40);
            const address = to_nimiq_address(raw_address);
            assertTrue(address.startsWith("NQ"), "Full pipeline produces NQ address");
            assertEqual(address.length, 36, "Correct length");
        });
        
        test("nano_ed25519 → nano address: full pipeline", () => {
            // Test the full: privkey → nano_ed25519_pubkey → to_nano_address pipeline
            const privkey = "0000000000000000000000000000000000000000000000000000000000000001";
            const pubkey = CryptoUtils.nano_ed25519_pubkey(privkey);
            const address = CryptoUtils.to_nano_address(pubkey);
            assertTrue(address.startsWith("nano_"), "Full pipeline produces nano_ address");
            assertEqual(address.length, 65, "Correct length");
        });
        
        // === CURVE Constants Tests ===
        
        test("CURVE: has required constants", () => {
            assertTrue(CryptoUtils.CURVE.P > 0n, "Has P");
            assertTrue(CryptoUtils.CURVE.n > 0n, "Has n");
            assertTrue(CryptoUtils.CURVE.Gx > 0n, "Has Gx");
            assertTrue(CryptoUtils.CURVE.Gy > 0n, "Has Gy");
        });
        
        // Run all tests
        function runAllTests() {
            const resultsDiv = document.getElementById("test-results");
            resultsDiv.innerHTML = "<span class='info'>Running tests...</span>";
            passed = 0;
            failed = 0;
        
            console.group("🧪 CryptoUtils Unit Tests");
            console.log("Running " + tests.length + " tests...");
        
            setTimeout(() => {
                let output = "";
        
                for (const t of tests) {
                    try {
                        t.fn();
                        output += "<span class='test-pass'>✓ " + t.name + "</span><br>\n";
                        passed++;
                    } catch (e) {
                        output += "<span class='test-fail'>✗ " + t.name + "\n  " + e.message + "</span><br>\n";
                        failed++;
                        logError("TEST: " + t.name, e);
                    }
                }
        
                console.log("✅ Passed: " + passed + " | ❌ Failed: " + failed);
                console.groupEnd();
        
                const summary = "<div class='test-count'>Tests: <span class='test-pass'>" + passed + " passed</span>, <span class='" + (failed ? "test-fail" : "") + "'>" + failed + " failed</span> of " + tests.length + " total</div>";
                resultsDiv.innerHTML = summary + output;
            }, 10);
        }
        
        // ============================================================
        // INTERACTIVE TOOLS
        // ============================================================
        
        // Test private keys derived from: "army van defense carry jealous true garbage claim echo media make crunch"
        const TEST_KEYS = {
            "btc-legacy": "L27rKoVgW4dYc1BxhD1X7jp9ixPGwnn3E2eggznmpYcuktDYPKaH", // m/44'/0'/0'/0/0
            "btc-segwit": "KymSva1GVQiHquxL2uGC9wve9YQjUqctJuCt2zpQFcvp7PKJiKNh", // m/84'/0'/0'/0/0
            "ltc-legacy": "T9pQEfFCnVriTEXoJPpxYAMNvKosvHp8HNd3q5NeMwQcngfQMFFY", // m/44'/2'/0'/0/0
            "ltc-segwit": "T5aCfmkZcxuq7psCuZ3dQdPTnoueogU3opMBoA8svxxWAqseeeZ2", // m/84'/2'/0'/0/0
            "dash": "XDVVxNodPJT8WfWLvybQnn3YNabtVLrrfTEfmCoomqE8FAxLdcZh", // m/44'/5'/0'/0/0
            "doge": "QSpQ294N775doUjovSbUULyVigMUzfjX8FSmMPM5aAewbkKKXEdG", // m/44'/3'/0'/0/0
            "eth": "0x73bf21bf06769f98dabcfac16c2f74e852da823effed12794e56876ede02d45d", // m/44'/60'/0'/0/0
            "bch": "L5QtfxVwgwBESpcnZ1goY3wkxDqTQ57A6yxrzTaxNzQwKdTuYrCg", // m/44'/145'/0'/0/0
            "kaspa": "L5BSTjqYFfzij8bznWuJcEnZ1n5y8bLq2GMnZomPxqWUyrbQ65RP" // m/44'/111111'/0'/0/0
        };
        
        // Helper to decode WIF to hex private key
        function wifToHex(wif) {
            let decodedHex = CryptoUtils.b58check_decode(wif);
            if (decodedHex.length === 68 && decodedHex.endsWith("01")) {
                return decodedHex.slice(2, 66);
            } else if (decodedHex.length === 66) {
                return decodedHex.slice(2);
            }
            throw new Error("Invalid WIF format");
        }
        
        // Derive public key from private key (WIF or hex)
        function derivePublicKey(privkeyInput, compressed = true) {
            let privkey = privkeyInput;
        
            // Handle 0x prefix for ETH
            if (privkey.startsWith("0x")) {
                privkey = privkey.slice(2);
            }
            // Handle WIF format
            else if (/^[1-9A-HJ-NP-Za-km-z]{50,52}$/.test(privkey)) {
                privkey = wifToHex(privkey);
            }
        
            // Ensure 32 bytes
            if (privkey.length < 64) privkey = privkey.padStart(64, "0");
        
            return CryptoUtils.get_publickey(privkey, compressed);
        }
        
        // Handle coin selection in Private Key section
        function onPrivkeyCoinChange() {
            const coin = document.getElementById("privkey-coin").value;
            if (coin && TEST_KEYS[coin]) {
                document.getElementById("privkey-input").value = TEST_KEYS[coin];
                // Sync the address coin selector (only if it's a UTXO coin)
                if (["btc-legacy", "btc-segwit", "ltc-legacy", "ltc-segwit", "dash", "doge"].includes(coin)) {
                    document.getElementById("address-coin").value = coin;
                    onAddressCoinChange();
                }
                // Generate the public key output
                testKeyGen();
            } else {
                document.getElementById("privkey-input").value = "";
                document.getElementById("privkey-output").innerHTML = "";
            }
        }
        
        // Handle coin selection in Address section  
        function onAddressCoinChange() {
            const coin = document.getElementById("address-coin").value;
            if (coin && TEST_KEYS[coin]) {
                const pubkey = derivePublicKey(TEST_KEYS[coin], true);
                document.getElementById("pubkey-input").value = pubkey;
        
                // Also update the Private Key section if it has content
                const privkeyOutput = document.getElementById("privkey-output");
                if (privkeyOutput.innerHTML && !privkeyOutput.innerHTML.includes("Enter a private key")) {
                    // Update the privkey input and regenerate output
                    document.getElementById("privkey-input").value = TEST_KEYS[coin];
                    document.getElementById("privkey-coin").value = coin;
                    testKeyGen();
                }
            }
        }
        
        // Helper to handle text-to-hex input automatically
        function auto_hex_convert(input) {
            if (!input) return {
                hex: "",
                msg: ""
            };
        
            let hexCandidate = input;
        
            // Check for 0x prefix and strip it
            if (input.toLowerCase().startsWith("0x")) {
                hexCandidate = input.slice(2);
            }
        
            // Check if remaining string contains non-hex chars (regex ignores case)
            if (/[^0-9a-fA-F]/.test(hexCandidate)) {
                // Treats input as text if non-hex chars are found
                const bits = CryptoUtils.to_bits(input),
                    hex = CryptoUtils.from_bits(bits);
                return {
                    hex: hex,
                    msg: "<span class='warn'>⚠️ Text input detected.</span> Converted to Hex: <span class='info'>" + hex + "</span>\n\n"
                };
            }
        
            // It is valid hex
            if (hexCandidate.length % 2 !== 0) {
                return {
                    hex: "0" + hexCandidate,
                    msg: "<span class='warn'>⚠️ Odd hex length.</span> Padded with leading zero.\n\n"
                };
            }
        
            return {
                hex: hexCandidate,
                msg: ""
            };
        }
        
        function testKeyGen() {
            let rawPrivkey = document.getElementById("privkey-input").value.trim(),
                output = document.getElementById("privkey-output"),
                selectedCoin = document.getElementById("privkey-coin").value;
        
            // Clear other outputs to prevent stale data
            document.getElementById("address-output").innerHTML = "";
            document.getElementById("wif-output").innerHTML = "";
        
            try {
                // If no input, show help message
                if (!rawPrivkey) {
                    output.innerHTML = "<span class='info'>Enter a private key or select a coin to auto-fill</span>";
                    return;
                }
        
                let privkey = rawPrivkey,
                    conversionMsg = "";
        
                // Check for WIF (Wallet Import Format)
                const isWifLike = /^[1-9A-HJ-NP-Za-km-z]{50,52}$/.test(rawPrivkey);
        
                if (isWifLike) {
                    try {
                        let decodedHex = CryptoUtils.b58check_decode(rawPrivkey);
        
                        if (decodedHex.length === 66) {
                            privkey = decodedHex.slice(2);
                            conversionMsg = "<span class='success'>✓ Valid WIF Detected (Uncompressed).</span> Decoded to Hex: <span class='info'>" + privkey + "</span>\n\n";
                        } else if (decodedHex.length === 68) {
                            if (decodedHex.endsWith("01")) {
                                privkey = decodedHex.slice(2, 66);
                                conversionMsg = "<span class='success'>✓ Valid WIF Detected (Compressed).</span> Decoded to Hex: <span class='info'>" + privkey + "</span>\n\n";
                            } else {
                                throw new Error("Invalid WIF compression flag");
                            }
                        } else {
                            throw new Error("Invalid WIF length");
                        }
                    } catch (e) {
                        if (rawPrivkey.length >= 50 && rawPrivkey.length <= 52 && /^[5KLc9TXQ]/.test(rawPrivkey)) {
                            throw new Error("Input looks like WIF but failed decoding. Check for typos (e.g. 'l' vs '1', '0' vs 'O') or checksum errors.");
                        }
                    }
                }
        
                // Check for 0x prefix (Ethereum hex format)
                if (!conversionMsg && rawPrivkey.startsWith("0x")) {
                    privkey = rawPrivkey.slice(2);
                    conversionMsg = "<span class='success'>✓ Ethereum hex format detected.</span>\n\n";
                }
        
                if (!conversionMsg) {
                    const conversion = auto_hex_convert(rawPrivkey);
                    privkey = conversion.hex;
                    conversionMsg = conversion.msg;
                }
        
                // Ensure 32 bytes (64 hex chars)
                if (privkey.length < 64) privkey = privkey.padStart(64, "0");
                if (privkey.length > 64) privkey = privkey.slice(0, 64);
        
                // Ed25519 coins (Nimiq, Nano)
                if (selectedCoin === "nimiq") {
                    const pubkey = CryptoUtils.ed25519_pubkey(privkey);
                    output.innerHTML = conversionMsg +
                        "<span class='info'>Private key (Hex):</span>\n" + privkey +
                        "\n\n<span class='info'>Public key (Ed25519 via SHA-512, 32 bytes):</span>\n" + pubkey;
                    document.getElementById("nimiq-privkey-input").value = privkey;
                    return;
                }
        
                if (selectedCoin === "nano") {
                    const pubkey = CryptoUtils.nano_ed25519_pubkey(privkey);
                    output.innerHTML = conversionMsg +
                        "<span class='info'>Private key (Hex):</span>\n" + privkey +
                        "\n\n<span class='info'>Public key (Ed25519 via Blake2b-512, 32 bytes):</span>\n" + pubkey;
                    document.getElementById("nano-privkey-input").value = privkey;
                    return;
                }
        
                // secp256k1 coins
                const compressed = CryptoUtils.get_publickey(privkey, true),
                    uncompressed = CryptoUtils.get_publickey(privkey, false);
        
                output.innerHTML = conversionMsg +
                    "<span class='info'>Private key (Hex):</span>\n" + privkey +
                    "\n\n<span class='info'>Public key (compressed, 33 bytes):</span>\n" + compressed +
                    "\n\n<span class='info'>Public key (uncompressed, 65 bytes):</span>\n" + uncompressed;
        
                // Populate the appropriate address field based on selected coin
                if (selectedCoin === "eth") {
                    document.getElementById("eth-pubkey-input").value = compressed;
                } else if (selectedCoin === "bch") {
                    document.getElementById("bch-pubkey-input").value = compressed;
                } else if (selectedCoin === "kaspa") {
                    document.getElementById("kaspa-pubkey-input").value = compressed;
                } else if (["btc-legacy", "btc-segwit", "ltc-legacy", "ltc-segwit", "dash", "doge"].includes(selectedCoin)) {
                    document.getElementById("pubkey-input").value = compressed;
                    document.getElementById("address-coin").value = selectedCoin;
                } else {
                    // No coin selected - fill the main address field
                    document.getElementById("pubkey-input").value = compressed;
                }
        
                // Always fill WIF input
                document.getElementById("wif-input").value = privkey;
        
            } catch (e) {
                logError("interactive tool", e);
                output.innerHTML = "<span class='error'>Error: " + (e.message || e) + "</span>";
            }
        }
        
        function testAddressGen() {
            const rawPubkey = document.getElementById("pubkey-input").value.replace(/\s/g, ""),
                selectedCoin = document.getElementById("address-coin").value,
                output = document.getElementById("address-output");
            try {
                if (!rawPubkey) {
                    output.innerHTML = "";
                    return;
                }
                const conversion = auto_hex_convert(rawPubkey),
                    pubkey = conversion.hex;
        
                const hash = CryptoUtils.hash160(pubkey);
                let address, addressType, coinName;
        
                switch (selectedCoin) {
                    case "btc-legacy":
                        address = CryptoUtils.pub_to_address("00", pubkey);
                        addressType = "Legacy (P2PKH)";
                        coinName = "Bitcoin";
                        break;
                    case "btc-segwit":
                        address = CryptoUtils.pub_to_address_bech32("bc", pubkey);
                        addressType = "Native SegWit (P2WPKH)";
                        coinName = "Bitcoin";
                        break;
                    case "ltc-legacy":
                        address = CryptoUtils.pub_to_address("30", pubkey);
                        addressType = "Legacy (P2PKH)";
                        coinName = "Litecoin";
                        break;
                    case "ltc-segwit":
                        address = CryptoUtils.pub_to_address_bech32("ltc", pubkey);
                        addressType = "Native SegWit (P2WPKH)";
                        coinName = "Litecoin";
                        break;
                    case "dash":
                        address = CryptoUtils.pub_to_address("4c", pubkey);
                        addressType = "Legacy (P2PKH)";
                        coinName = "Dash";
                        break;
                    case "doge":
                        address = CryptoUtils.pub_to_address("1e", pubkey);
                        addressType = "Legacy (P2PKH)";
                        coinName = "Dogecoin";
                        break;
                    default:
                        address = CryptoUtils.pub_to_address("00", pubkey);
                        addressType = "Legacy (P2PKH)";
                        coinName = "Bitcoin";
                }
        
                output.innerHTML = conversion.msg +
                    "<span class='info'>Public key:</span>\n" + pubkey +
                    "\n\n<span class='info'>Hash160:</span> " + hash +
                    "\n\n<span class='warn'>═══ " + coinName + " ═══</span>\n" + addressType + ":  " + address;
            } catch (e) {
                logError("interactive tool", e);
                output.innerHTML = "<span class='error'>Error: " + (e.message || e) + "</span>";
            }
        }
        
        function testEthAddress() {
            let rawPubkey = document.getElementById("eth-pubkey-input").value.replace(/\s/g, ""),
                output = document.getElementById("eth-output");
            try {
                // Check if keccak functions are available
                if (typeof keccak_256 === "undefined") {
                    output.innerHTML = "<span class='warn'>⚠️ CryptoUtils.keccak_256 is not available.</span>\n\n<span class='muted'>keccak_256 should be available via CryptoUtils.keccak_256.</span>";
                    return;
                }
        
                if (!rawPubkey) {
                    output.innerHTML = "";
                    return;
                }
        
                const conversion = auto_hex_convert(rawPubkey);
                let pubkey = conversion.hex,
                    msg = conversion.msg;
        
                const address = CryptoUtils.pub_to_eth_address(pubkey),
                    checksummed = CryptoUtils.to_checksum_address(address);
                output.innerHTML = msg +
                    "<span class='info'>Public key (uncompressed):</span>\n" + pubkey +
                    "\n\n<span class='info'>Ethereum address:</span>\n" + address +
                    "\n\n<span class='info'>Checksummed (EIP-55):</span>\n" + checksummed;
            } catch (e) {
                logError("interactive tool", e);
                output.innerHTML = "<span class='error'>Error: " + (e.message || e) + "</span>";
            }
        }
        
        function testBchAddress() {
            const rawPubkey = document.getElementById("bch-pubkey-input").value.replace(/\s/g, ""),
                output = document.getElementById("bch-output");
            try {
                // Check if cashaddr library is available
                if (typeof cashaddr === "undefined") {
                    output.innerHTML = "<span class='warn'>⚠️ Bitcoin Cash address conversion requires the cashaddr library.</span>";
                    return;
                }
        
                if (!rawPubkey) {
                    output.innerHTML = "";
                    return;
                }
        
                const conversion = auto_hex_convert(rawPubkey),
                    pubkey = conversion.hex;
        
                // First generate legacy address from pubkey
                const legacyAddress = CryptoUtils.pub_to_address("00", pubkey),
                    cashAddr = CryptoUtils.pub_to_cashaddr(legacyAddress),
                    legacy = CryptoUtils.bch_legacy("bitcoincash:" + cashAddr);
                output.innerHTML = conversion.msg +
                    "<span class='info'>Public key:</span>\n" + pubkey +
                    "\n\n<span class='info'>Legacy address:</span>\n" + legacyAddress +
                    "\n\n<span class='info'>CashAddr format:</span>\nbitcoincash:" + cashAddr +
                    "\n\n<span class='info'>Back to legacy:</span>\n" + legacy;
            } catch (e) {
                logError("interactive tool", e);
                output.innerHTML = "<span class='error'>Error: " + (e.message || e) + "</span>";
            }
        }
        
        function testKaspaAddress() {
            const rawPubkey = document.getElementById("kaspa-pubkey-input").value.replace(/\s/g, ""),
                output = document.getElementById("kaspa-output");
            try {
                if (!rawPubkey) {
                    output.innerHTML = "";
                    return;
                }
        
                const conversion = auto_hex_convert(rawPubkey),
                    pubkey = conversion.hex;
        
                // Kaspa uses x-only pubkey (strips 02/03 prefix from compressed pubkey)
                const xOnlyPubkey = pubkey.length === 66 ? pubkey.slice(2) : pubkey,
                    address = CryptoUtils.pub_to_kaspa_address(pubkey);
        
                output.innerHTML = conversion.msg +
                    "<span class='info'>Public key (compressed):</span>\n" + pubkey +
                    "\n\n<span class='info'>X-only pubkey (32 bytes):</span>\n" + xOnlyPubkey +
                    "\n\n<span class='warn'>═══ Kaspa ═══</span>\n" +
                    "<span class='info'>Address:</span>\n" + address;
            } catch (e) {
                logError("interactive tool", e);
                output.innerHTML = "<span class='error'>Error: " + (e.message || e) + "</span>";
            }
        }
        
        function testHash() {
            const input = document.getElementById("hash-input").value,
                type = document.getElementById("hash-type").value,
                output = document.getElementById("hash-output");
            try {
                let result, algo, msg = "";
        
                switch (type) {
                    case "sha256":
                        // Convert text to bits first
                        const bits = CryptoUtils.to_bits(input);
                        result = CryptoUtils.hmacsha(bits, "sha256");
                        algo = "SHA256 (text input)";
                        break;
                    case "sha256hex":
                        const conv256 = auto_hex_convert(input);
                        msg = conv256.msg;
                        result = CryptoUtils.hmacsha(conv256.hex, "sha256", "hex");
                        algo = "SHA256 (hex input)";
                        break;
                    case "hash160":
                        const conv160 = auto_hex_convert(input);
                        msg = conv160.msg;
                        result = CryptoUtils.hash160(conv160.hex);
                        algo = "Hash160 (SHA256 + RIPEMD160)";
                        break;
                    case "ripemd160":
                        const convRipe = auto_hex_convert(input);
                        msg = convRipe.msg;
                        result = CryptoUtils.hmacsha(convRipe.hex, "ripemd160", "hex");
                        algo = "RIPEMD160 (hex input)";
                        break;
                    case "keccak256":
                        const convKeccak = auto_hex_convert(input);
                        msg = convKeccak.msg;
                        result = CryptoUtils.keccak_256(CryptoUtils.hex_to_bytes(convKeccak.hex));
                        algo = "Keccak-256 (hex input)";
                        break;
                    case "blake2b-256": {
                        const convB256 = auto_hex_convert(input);
                        msg = convB256.msg;
                        const hashB256 = CryptoUtils.blake2b(CryptoUtils.hex_to_bytes(convB256.hex), 32);
                        result = CryptoUtils.bytes_to_hex(hashB256);
                        algo = "Blake2b-256 (hex input)";
                        break;
                    }
                    case "blake2b-512": {
                        const convB512 = auto_hex_convert(input);
                        msg = convB512.msg;
                        const hashB512 = CryptoUtils.blake2b(CryptoUtils.hex_to_bytes(convB512.hex), 64);
                        result = CryptoUtils.bytes_to_hex(hashB512);
                        algo = "Blake2b-512 (hex input)";
                        break;
                    }
                    case "md5":
                        result = CryptoUtils.md5(input);
                        algo = "MD5 (text input)";
                        break;
                }
                output.innerHTML = msg +
                    "<span class='info'>Input:</span> " + input +
                    "\n<span class='info'>Algorithm:</span> " + algo +
                    "\n<span class='info'>Hash:</span> " + result +
                    "\n<span class='info'>Length:</span> " + result.length / 2 + " bytes";
            } catch (e) {
                logError("interactive tool", e);
                output.innerHTML = "<span class='error'>Error: " + (e.message || e) + "</span>";
            }
        }
        
        function testAesEncrypt() {
            const plaintext = document.getElementById("aes-plaintext").value,
                password = document.getElementById("aes-password").value,
                output = document.getElementById("aes-output");
            try {
                // Convert password to base64 key (pad/trim to 16 bytes for AES-128)
                const paddedKey = (password + "0000000000000000").slice(0, 16),
                    key = btoa(paddedKey),
                    encrypted = CryptoUtils.aes_enc(plaintext, key);
                document.getElementById("aes-plaintext").value = encrypted;
                output.innerHTML = "<span class='info'>Plaintext:</span> " + plaintext + "\n<span class='info'>Password:</span> " + password + "\n<span class='info'>Key (base64):</span> " + key + "\n<span class='info'>Encrypted:</span>\n" + encrypted + "\n<span class='success'>✓ Encrypted (copied to input field)</span>";
            } catch (e) {
                logError("interactive tool", e);
                output.innerHTML = "<span class='error'>Error: " + (e.message || e) + "</span>";
            }
        }
        
        function testAesDecrypt() {
            const ciphertext = document.getElementById("aes-plaintext").value,
                password = document.getElementById("aes-password").value,
                output = document.getElementById("aes-output");
            try {
                // Convert password to base64 key (pad/trim to 16 bytes for AES-128)
                const paddedKey = (password + "0000000000000000").slice(0, 16),
                    key = btoa(paddedKey),
                    decrypted = CryptoUtils.aes_dec(ciphertext, key);
                if (decrypted === false) {
                    throw new Error("Decryption failed - wrong key or corrupted data");
                }
                document.getElementById("aes-plaintext").value = decrypted;
                output.innerHTML = "<span class='info'>Ciphertext:</span>\n" + ciphertext + "\n<span class='info'>Password:</span> " + password + "\n<span class='info'>Decrypted:</span> " + decrypted + "\n<span class='success'>✓ Decrypted (copied to input field)</span>";
            } catch (e) {
                logError("interactive tool", e);
                output.innerHTML = "<span class='error'>Error: " + (e.message || e) + "</span>";
            }
        }
        
        function testLnurlDecode() {
            const input = document.getElementById("lnurl-decode-input").value.trim(),
                output = document.getElementById("lnurl-output");
            try {
                const decodedObj = CryptoUtils.lnurl_decodeb32(input);
                if (!decodedObj || !decodedObj.data) throw new Error("Invalid LNURL");
        
                // Convert 5-bit words back to 8-bit bytes
                const bytes = CryptoUtils.from_words(decodedObj.data),
                    // Convert bytes to string (URL)
                    url = CryptoUtils.unbuffer(new Uint8Array(bytes));
        
                output.innerHTML = "<span class='info'>LNURL:</span>\n" + input +
                    "\n\n<span class='info'>Decoded URL:</span>\n" + url;
            } catch (e) {
                logError("interactive tool", e);
                output.innerHTML = "<span class='error'>Error: " + (e.message || e) + "</span>";
            }
        }
        
        function testLnurlEncode() {
            const input = document.getElementById("lnurl-encode-input").value.trim(),
                output = document.getElementById("lnurl-output");
            try {
                // Convert string URL to bytes
                const bytes = CryptoUtils.buffer(input), // returns Uint8Array
                    // Convert 8-bit bytes to 5-bit words
                    words = CryptoUtils.to_words(Array.from(bytes)),
                    // Bech32 encode with HRP "lnurl"
                    encoded = CryptoUtils.bech32_encode("lnurl", words);
        
                output.innerHTML = "<span class='info'>URL:</span>\n" + input +
                    "\n\n<span class='info'>Encoded LNURL:</span>\n" + encoded.toUpperCase();
            } catch (e) {
                logError("interactive tool", e);
                output.innerHTML = "<span class='error'>Error: " + (e.message || e) + "</span>";
            }
        }
        
        function testScriptHash() {
            const address = document.getElementById("scripthash-input").value.trim(),
                output = document.getElementById("scripthash-output");
            try {
                const result = CryptoUtils.address_to_scripthash(address);
                output.innerHTML = "<span class='info'>Address:</span> " + address + "\n\n<span class='info'>ScriptPubKey:</span>\n" + result.script_pub_key + "\n\n<span class='info'>Script Hash (Electrum format):</span>\n" + result.hash;
            } catch (e) {
                logError("interactive tool", e);
                output.innerHTML = "<span class='error'>Error: " + (e.message || e) + "</span>";
            }
        }
        
        function testWif() {
            const rawPrivkey = document.getElementById("wif-input").value.replace(/\s/g, ""),
                network = document.getElementById("wif-network").value,
                output = document.getElementById("wif-output");
            try {
                if (!rawPrivkey) {
                    output.innerHTML = "";
                    return;
                }
                const conversion = auto_hex_convert(rawPrivkey),
                    privkey = conversion.hex;
        
                // privkey_wif(versionbytes, hexkey, compressed)
                const wif = CryptoUtils.privkey_wif(network, privkey, true),
                    wifUncompressed = CryptoUtils.privkey_wif(network, privkey, false),
                    networkName = {
                        "80": "Bitcoin Mainnet",
                        "ef": "Bitcoin Testnet",
                        "b0": "Litecoin Mainnet"
                    } [network];
                output.innerHTML = conversion.msg +
                    "<span class='info'>Private key:</span>\n" + privkey +
                    "\n\n<span class='info'>Network:</span> " + networkName + " (prefix: " + network + ")" +
                    "\n\n<span class='info'>WIF (compressed):</span>\n" + wif +
                    "\n\n<span class='info'>WIF (uncompressed):</span>\n" + wifUncompressed;
            } catch (e) {
                logError("interactive tool", e);
                output.innerHTML = "<span class='error'>Error: " + (e.message || e) + "</span>";
            }
        }
        
        function testStringUtils() {
            const input = document.getElementById("string-input").value,
                output = document.getElementById("string-output");
            try {
                const cleaned = CryptoUtils.clean_string(input),
                    words = CryptoUtils.split_words(cleaned),
                    rejoined = CryptoUtils.join_words(words),
                    normalized = CryptoUtils.normalize_string(input);
        
                output.innerHTML = "<span class='info'>Original:</span> \"" + input + "\"\n<span class='info'>clean_string:</span> \"" + cleaned + "\"\n<span class='info'>split_words:</span> [" + words.map(function(w) {
                    return '"' + w + '"';
                }).join(", ") + "]\n<span class='info'>join_words:</span> \"" + rejoined + "\"\n<span class='info'>normalize_string:</span> \"" + normalized + "\"";
            } catch (e) {
                logError("interactive tool", e);
                output.innerHTML = "<span class='error'>Error: " + (e.message || e) + "</span>";
            }
        }
        
        function testHexBytes() {
            const rawInput = document.getElementById("hex-input").value.replace(/\s/g, ""),
                output = document.getElementById("hex-output");
            try {
                const conversion = auto_hex_convert(rawInput),
                    input = conversion.hex,
                    bytes = CryptoUtils.hex_to_bytes(input),
                    backToHex = CryptoUtils.bytes_to_hex(bytes),
                    decimal = Array.from(bytes).join(", ");
        
                output.innerHTML = conversion.msg +
                    "<span class='info'>Input (hex):</span> " + input +
                    "\n<span class='info'>Bytes (decimal):</span> [" + decimal + "]" +
                    "\n<span class='info'>Bytes (length):</span> " + bytes.length +
                    "\n<span class='info'>Back to hex:</span> " + backToHex +
                    "\n<span class='success'>✓ Conversion successful</span>";
            } catch (e) {
                logError("interactive tool", e);
                output.innerHTML = "<span class='error'>Error: " + (e.message || e) + "</span>";
            }
        }
        
        function testBase58Encode() {
            const rawInput = document.getElementById("b58-input").value.replace(/\s/g, ""),
                output = document.getElementById("b58-output");
            try {
                const conversion = auto_hex_convert(rawInput),
                    input = conversion.hex,
                    encoded = CryptoUtils.b58enc(input);
                output.innerHTML = conversion.msg +
                    "<span class='info'>Hex input:</span> " + input +
                    "\n<span class='info'>Base58:</span> " + encoded;
            } catch (e) {
                logError("interactive tool", e);
                output.innerHTML = "<span class='error'>Error: " + (e.message || e) + "</span>";
            }
        }
        
        function testBase58Decode() {
            const input = document.getElementById("b58-input").value.trim(),
                output = document.getElementById("b58-output");
            try {
                // Decode assumes input is Base58 string
                const decoded = CryptoUtils.b58dec(input);
                output.innerHTML = "<span class='info'>Base58 input:</span> " + input + "\n<span class='info'>Hex:</span> " + decoded;
            } catch (e) {
                logError("interactive tool", e);
                output.innerHTML = "<span class='error'>Error: " + (e.message || e) + "</span>";
            }
        }
        
        function testBase58CheckEncode() {
            const rawInput = document.getElementById("b58check-input").value.replace(/\s/g, ""),
                output = document.getElementById("b58check-output");
            try {
                const conversion = auto_hex_convert(rawInput),
                    input = conversion.hex,
                    encoded = CryptoUtils.b58check_encode(input);
                output.innerHTML = conversion.msg +
                    "<span class='info'>Hex payload:</span> " + input +
                    "\n<span class='info'>Base58Check:</span> " + encoded +
                    "\n<span class='success'>✓ Checksum added</span>";
            } catch (e) {
                logError("interactive tool", e);
                output.innerHTML = "<span class='error'>Error: " + (e.message || e) + "</span>";
            }
        }
        
        function testBase58CheckDecode() {
            const input = document.getElementById("b58check-input").value.trim(),
                output = document.getElementById("b58check-output");
            try {
                const decoded = CryptoUtils.b58check_decode(input);
                output.innerHTML = "<span class='info'>Base58Check input:</span> " + input + "\n<span class='info'>Hex payload:</span> " + decoded + "\n<span class='success'>✓ Checksum valid</span>";
            } catch (e) {
                logError("interactive tool", e);
                output.innerHTML = "<span class='error'>Error: " + (e.message || e) + "</span>";
            }
        }
        
        function testNimiqAddress() {
            const rawPrivkey = document.getElementById("nimiq-privkey-input").value.replace(/\s/g, ""),
                output = document.getElementById("nimiq-output");
            try {
                if (!rawPrivkey) {
                    output.innerHTML = "";
                    return;
                }
                const conversion = auto_hex_convert(rawPrivkey);
                let privkey = conversion.hex;
                if (privkey.length < 64) privkey = privkey.padStart(64, "0");
        
                const pubkey = CryptoUtils.ed25519_pubkey(privkey),
                    hash = CryptoUtils.blake2b(CryptoUtils.hex_to_bytes(pubkey)),
                    hashHex = CryptoUtils.bytes_to_hex(hash),
                    raw_address = hashHex.slice(0, 40),
                    address = to_nimiq_address(raw_address);
        
                output.innerHTML = conversion.msg +
                    "<span class='info'>Private key:</span>\n" + privkey +
                    "\n\n<span class='info'>Public key (Ed25519 via SHA-512):</span>\n" + pubkey +
                    "\n\n<span class='info'>Blake2b-256 hash:</span>\n" + hashHex +
                    "\n\n<span class='info'>First 20 bytes (address hash):</span>\n" + raw_address +
                    "\n\n<span class='warn'>═══ Nimiq ═══</span>\n" +
                    "<span class='info'>Address:</span> " + address;
            } catch (e) {
                logError("interactive tool", e);
                output.innerHTML = "<span class='error'>Error: " + (e.message || e) + "</span>";
            }
        }
        
        function testNanoAddress() {
            const rawPrivkey = document.getElementById("nano-privkey-input").value.replace(/\s/g, ""),
                output = document.getElementById("nano-output");
            try {
                if (!rawPrivkey) {
                    output.innerHTML = "";
                    return;
                }
                const conversion = auto_hex_convert(rawPrivkey);
                let privkey = conversion.hex;
                if (privkey.length < 64) privkey = privkey.padStart(64, "0");
        
                const pubkey = CryptoUtils.nano_ed25519_pubkey(privkey),
                    address = CryptoUtils.to_nano_address(pubkey),
                    checksum = CryptoUtils.blake2b(CryptoUtils.hex_to_bytes(pubkey), 5),
                    checksumHex = CryptoUtils.bytes_to_hex(checksum);
        
                output.innerHTML = conversion.msg +
                    "<span class='info'>Private key:</span>\n" + privkey +
                    "\n\n<span class='info'>Public key (Ed25519 via Blake2b-512):</span>\n" + pubkey +
                    "\n\n<span class='info'>Blake2b-5 checksum:</span> " + checksumHex +
                    "\n\n<span class='warn'>═══ Nano ═══</span>\n" +
                    "<span class='info'>Address:</span> " + address;
            } catch (e) {
                logError("interactive tool", e);
                output.innerHTML = "<span class='error'>Error: " + (e.message || e) + "</span>";
            }
        }
        
        function testBlake2b() {
            const rawInput = document.getElementById("blake2b-input").value,
                outlen = parseInt(document.getElementById("blake2b-outlen").value),
                output = document.getElementById("blake2b-output");
            try {
                const conversion = auto_hex_convert(rawInput);
                let inputBytes;
                if (conversion.msg) {
                    // Text was converted to hex
                    inputBytes = CryptoUtils.hex_to_bytes(conversion.hex);
                } else {
                    inputBytes = CryptoUtils.hex_to_bytes(conversion.hex);
                }
                const hash = CryptoUtils.blake2b(inputBytes, outlen),
                    hashHex = CryptoUtils.bytes_to_hex(hash);
        
                output.innerHTML = conversion.msg +
                    "<span class='info'>Input (hex):</span> " + conversion.hex +
                    "\n<span class='info'>Input length:</span> " + inputBytes.length + " bytes" +
                    "\n<span class='info'>Output length:</span> " + outlen + " bytes" +
                    "\n\n<span class='info'>Blake2b hash:</span>\n" + hashHex;
            } catch (e) {
                logError("interactive tool", e);
                output.innerHTML = "<span class='error'>Error: " + (e.message || e) + "</span>";
            }
        }
        
        function testNanoToRaw() {
            const input = document.getElementById("nano-raw-input").value.trim(),
                output = document.getElementById("nano-raw-output");
            try {
                if (!input) {
                    output.innerHTML = "";
                    return;
                }
                const raw = CryptoUtils.nano_to_raw(input);
                output.innerHTML = "<span class='info'>NANO amount:</span> " + input +
                    "\n<span class='info'>RAW amount:</span>\n" + raw +
                    "\n\n<span class='info'>RAW digits:</span> " + raw.length;
            } catch (e) {
                logError("interactive tool", e);
                output.innerHTML = "<span class='error'>Error: " + (e.message || e) + "</span>";
            }
        }
        
        function testBech32Decode() {
            const input = document.getElementById("bech32-input").value.trim(),
                output = document.getElementById("bech32-output");
            try {
                const decoded = CryptoUtils.bech32_decode(input);
                if (!decoded) throw new Error("Invalid bech32 string");
                const program = CryptoUtils.from_words(decoded.data.slice(1)),
                    programHex = program.map(b => b.toString(16).padStart(2, "0")).join("");
                output.innerHTML = "<span class='info'>Input:</span> " + input +
                    "\n<span class='info'>HRP:</span> " + decoded.hrp +
                    "\n<span class='info'>Encoding:</span> " + decoded.encoding +
                    "\n<span class='info'>Witness version:</span> " + decoded.data[0] +
                    "\n<span class='info'>Program (hex):</span> " + programHex +
                    "\n<span class='info'>Program length:</span> " + program.length + " bytes";
            } catch (e) {
                logError("interactive tool", e);
                output.innerHTML = "<span class='error'>Error: " + (e.message || e) + "</span>";
            }
        }
        
        function testBech32Encode() {
            const hrp = document.getElementById("bech32-hrp").value.trim(),
                rawData = document.getElementById("bech32-data").value.replace(/\s/g, ""),
                output = document.getElementById("bech32-output");
            try {
                const conversion = auto_hex_convert(rawData),
                    dataHex = conversion.hex,
                    dataBytes = CryptoUtils.hex_to_bytes(dataHex),
                    words = CryptoUtils.to_words(Array.from(dataBytes));
        
                words.unshift(0);
                const encoded = CryptoUtils.bech32_encode(hrp, words);
                output.innerHTML = conversion.msg +
                    "<span class='info'>HRP:</span> " + hrp +
                    "\n<span class='info'>Data (hex):</span> " + dataHex +
                    "\n<span class='info'>Bech32:</span> " + encoded;
            } catch (e) {
                logError("interactive tool", e);
                output.innerHTML = "<span class='error'>Error: " + (e.message || e) + "</span>";
            }
        }
        
        function testBigIntConvert() {
            const input = document.getElementById("bigint-input").value.trim(),
                output = document.getElementById("bigint-output");
            try {
                let hexVal, decVal;
        
                // Check if input is hex or decimal
                if (/^[0-9a-fA-F]+$/.test(input) && /[a-fA-F]/.test(input)) {
                    // Contains a-f, so it's definitely hex
                    hexVal = input.toLowerCase();
                    decVal = CryptoUtils.hex_to_dec(hexVal);
                } else if (/^0x/i.test(input)) {
                    // Has 0x prefix
                    hexVal = input.slice(2).toLowerCase();
                    decVal = CryptoUtils.hex_to_dec(hexVal);
                } else if (/^[0-9]+$/.test(input)) {
                    // Only digits - treat as decimal
                    decVal = BigInt(input);
                    hexVal = decVal.toString(16);
                } else {
                    // Default to hex
                    hexVal = input.toLowerCase();
                    decVal = CryptoUtils.hex_to_dec(hexVal);
                }
        
                output.innerHTML = "<span class='info'>Input:</span> " + input +
                    "\n\n<span class='info'>Hex:</span> " + hexVal +
                    "\n<span class='info'>Hex (0x):</span> 0x" + hexVal +
                    "\n<span class='info'>Hex (padded 64):</span> " + hexVal.padStart(64, "0") +
                    "\n\n<span class='info'>Decimal:</span> " + decVal.toString() +
                    "\n<span class='info'>Bytes:</span> " + Math.ceil(hexVal.length / 2);
            } catch (e) {
                logError("interactive tool", e);
                output.innerHTML = "<span class='error'>Error: " + (e.message || e) + "</span>";
            }
        }
        
        function testModArith() {
            const aInput = document.getElementById("mod-a").value.trim(),
                op = document.getElementById("mod-op").value,
                output = document.getElementById("mod-output");
            try {
                const P = CryptoUtils.CURVE.P;
                let a;
        
                // Parse input as hex
                if (/^0x/i.test(aInput)) {
                    a = BigInt(aInput);
                } else if (/^[0-9a-fA-F]+$/.test(aInput)) {
                    a = BigInt("0x" + aInput);
                } else {
                    a = BigInt(aInput);
                }
        
                let result, resultHex, opName;
        
                switch (op) {
                    case "mod":
                        result = CryptoUtils.mod(a, P);
                        opName = "a mod P";
                        break;
                    case "invert":
                        result = CryptoUtils.invert(a, P);
                        opName = "modular inverse of a";
                        break;
                    case "sqrt":
                        result = CryptoUtils.sqrt_mod(a);
                        opName = "modular square root of a";
                        break;
                }
        
                resultHex = result.toString(16);
        
                output.innerHTML = "<span class='info'>a (hex):</span> " + a.toString(16) +
                    "\n<span class='info'>a (dec):</span> " + a.toString() +
                    "\n\n<span class='info'>Operation:</span> " + opName +
                    "\n\n<span class='info'>Result (hex):</span>\n" + resultHex +
                    "\n\n<span class='info'>Result (dec):</span>\n" + result.toString();
            } catch (e) {
                logError("interactive tool", e);
                output.innerHTML = "<span class='error'>Error: " + (e.message || e) + "</span>";
            }
        }
        
        // Run tests on load
        window.onload = function() {
            // Pre-populate ETH public key (compressed, derived from test mnemonic)
            const ethPubkey = derivePublicKey(TEST_KEYS["eth"], true);
            document.getElementById("eth-pubkey-input").value = ethPubkey;
        
            // Pre-populate BCH public key (compressed, derived from test mnemonic)
            const bchPubkey = derivePublicKey(TEST_KEYS["bch"], true);
            document.getElementById("bch-pubkey-input").value = bchPubkey;
        
            // Pre-populate Kaspa public key (use test vector from crypto_utils_const)
            document.getElementById("kaspa-pubkey-input").value = test_pubkey_kaspa;
        
            // Set default address coin to BTC SegWit and populate its public key
            document.getElementById("address-coin").value = "btc-segwit";
            const btcPubkey = derivePublicKey(TEST_KEYS["btc-segwit"], true);
            document.getElementById("pubkey-input").value = btcPubkey;
        
            // Leave privkey-input empty (user can select coin from dropdown)
            document.getElementById("privkey-input").value = "";
        
            // Hex Bytes: Private Key Hex (BTC SegWit)
            document.getElementById("hex-input").value = "dae1479836371c6670870f2053153648605c316719572d4c0b53364f0b2f5341";
        
            // Base58 Encode: Hex payload of Legacy Address
            document.getElementById("b58-input").value = "00686940d341398516035f83897764d0dd13670985";
        
            // Base58Check Encode: Hex payload of Legacy Address
            document.getElementById("b58check-input").value = "00686940d341398516035f83897764d0dd13670985";
        
            // Bech32 Encode/Decode: Segwit Address from seed
            document.getElementById("bech32-input").value = test_address_bech32;
            document.getElementById("bech32-data").value = "43fa2fcaae57c603ca1018c5ac846b5273e4fb2d"; // Click Decode first to get the Program hex
        
            // Script Hash: Segwit Address
            document.getElementById("scripthash-input").value = test_address_bech32;
        
            // Run automated tests
            runAllTests();
        };
