package dev.clak.android

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import java.security.SecureRandom
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Encrypts what must stay secret with a key that never leaves the phone's Keystore: a copy of
 * the app's files is no use elsewhere.
 */
object Vault {
    fun encrypt(secret: ByteArray): String {
        val cipher = Cipher.getInstance(WAY)
        cipher.init(Cipher.ENCRYPT_MODE, key())
        val parts = listOf(cipher.iv, cipher.doFinal(secret))
        return parts.joinToString(" ") { Base64.encodeToString(it, Base64.NO_WRAP) }
    }

    fun decrypt(text: String): ByteArray {
        val (iv, bytes) = text.split(' ').map { Base64.decode(it, Base64.NO_WRAP) }
        val cipher = Cipher.getInstance(WAY)
        cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, iv))
        return cipher.doFinal(bytes)
    }

    /**
     * The key of the hub's own secrets, the MCP servers' tokens: always the same, or a new one
     * if the phone has lost the Keystore's, and then the tokens are to be written again. Throws
     * if the Keystore only fails now: a new key would lose them for nothing.
     */
    fun hubKey(context: Context): ByteArray {
        val file = context.getSharedPreferences("hub", Context.MODE_PRIVATE)
        file.getString(HUB_KEY, null)?.let { kept -> read { decrypt(kept) }?.let { return it } }
        return ByteArray(32).also { key ->
            SecureRandom().nextBytes(key)
            // Without the Keystore it lasts as long as the hub.
            runCatching { file.edit().putString(HUB_KEY, encrypt(key)).apply() }
        }
    }

    /** What [decrypt] gives, tried again if the Keystore fails; null only if it can never be read again. */
    internal fun read(decrypt: () -> ByteArray): ByteArray? {
        repeat(ATTEMPTS - 1) {
            try {
                return decrypt()
            } catch (e: Exception) {
                if (isLost(e)) return null
                Thread.sleep(PAUSE)
            }
        }
        return try {
            decrypt()
        } catch (e: Exception) {
            if (isLost(e)) null else throw IllegalStateException("The phone's Keystore doesn't answer. Try again.", e)
        }
    }

    /**
     * The key that wrote it isn't there any more: gone, and [key] has made another, which doesn't
     * open it, or no longer valid. Or what was written is broken.
     */
    private fun isLost(e: Exception) = e is IllegalArgumentException || e is IndexOutOfBoundsException ||
        generateSequence<Throwable>(e) { it.cause }.any { it is AEADBadTagException || it is KeyPermanentlyInvalidatedException }

    private fun key(): SecretKey {
        val store = KeyStore.getInstance(STORE).apply { load(null) }
        (store.getKey(KEY, null) as? SecretKey)?.let { return it }
        val use = KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
        val spec = KeyGenParameterSpec.Builder(KEY, use)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .build()
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE).apply { init(spec) }.generateKey()
    }

    private const val STORE = "AndroidKeyStore"
    private const val WAY = "AES/GCM/NoPadding"

    /** The name it was born with, when only the tunnels had secrets. */
    private const val KEY = "tunnels"
    private const val HUB_KEY = "key"
    private const val ATTEMPTS = 3
    private const val PAUSE = 200L
}
