package com.najakat.express

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import kotlin.math.PI
import kotlin.math.sin

/**
 * Short, distinct in-app notification previews for NAJAKAT EXPRESS.
 * Call play(context, SoundKind...) from a user-visible preview button or notification action.
 * This does not change the phone's system ringtone.
 */
object NajakatSoundPreview {
    enum class SoundKind {
        CUSTOMER, SELLER, DELIVERY_PARTNER, VEHICLE, OWNER, PAYMENT, NEW_ORDER, SUPPORT_ALERT
    }

    @Volatile
    private var currentTrack: AudioTrack? = null

    @Synchronized
    fun stop() {
        currentTrack?.let { track ->
            try {
                track.stop()
            } catch (_: IllegalStateException) {
                // Track may already have completed.
            }
            track.release()
        }
        currentTrack = null
    }

    @Synchronized
    fun play(kind: SoundKind) {
        stop()
        val sampleRate = 44100
        val melody = when (kind) {
            SoundKind.CUSTOMER -> intArrayOf(523, 659, 784, 659, 523)
            SoundKind.SELLER -> intArrayOf(659, 784, 988, 784, 659)
            SoundKind.DELIVERY_PARTNER -> intArrayOf(392, 494, 587, 740, 587)
            SoundKind.VEHICLE -> intArrayOf(440, 554, 698, 880, 698)
            SoundKind.OWNER -> intArrayOf(784, 988, 1175, 988, 784)
            SoundKind.PAYMENT -> intArrayOf(880, 1046, 880, 1318, 1046)
            SoundKind.NEW_ORDER -> intArrayOf(587, 740, 880, 1175, 880)
            SoundKind.SUPPORT_ALERT -> intArrayOf(740, 587, 740, 494, 659)
        }

        val noteMs = 420
        val gapMs = 70
        val totalSamples = melody.size * (noteMs + gapMs) * sampleRate / 1000
        val samples = ShortArray(totalSamples)
        var cursor = 0
        melody.forEachIndexed { index, frequency ->
            val noteSamples = noteMs * sampleRate / 1000
            for (i in 0 until noteSamples) {
                val envelope = minOf(1.0, i / 500.0, (noteSamples - i) / 900.0)
                val wave = sin(2.0 * PI * frequency * i / sampleRate)
                samples[cursor++] = (wave * envelope * 5200.0).toInt().toShort()
            }
            cursor += gapMs * sampleRate / 1000
        }

        val track = AudioTrack.Builder()
            .setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build()
            )
            .setAudioFormat(
                AudioFormat.Builder()
                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                    .setSampleRate(sampleRate)
                    .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                    .build()
            )
            .setTransferMode(AudioTrack.MODE_STATIC)
            .setBufferSizeInBytes(samples.size * 2)
            .build()

        track.write(samples, 0, samples.size)
        currentTrack = track
        track.play()
    }
}
