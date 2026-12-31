package com.najakat.express

import android.media.AudioManager
import android.media.ToneGenerator

/**
 * Small on-device preview tones for the app's sound-preview screen.
 * These are UI notification tones, not the branded Suno/IVR recordings.
 */
internal object NajakatSoundPreview {
    enum class SoundKind {
        CUSTOMER,
        SELLER,
        DELIVERY_PARTNER,
        VEHICLE,
        OWNER,
        PAYMENT,
        NEW_ORDER,
        SUPPORT_ALERT
    }

    private var toneGenerator: ToneGenerator? = null

    @Synchronized
    fun play(kind: SoundKind) {
        stop()
        val tone = when (kind) {
            SoundKind.CUSTOMER -> ToneGenerator.TONE_PROP_BEEP
            SoundKind.SELLER -> ToneGenerator.TONE_DTMF_1
            SoundKind.DELIVERY_PARTNER -> ToneGenerator.TONE_DTMF_2
            SoundKind.VEHICLE -> ToneGenerator.TONE_DTMF_3
            SoundKind.OWNER -> ToneGenerator.TONE_PROP_ACK
            SoundKind.PAYMENT -> ToneGenerator.TONE_PROP_BEEP2
            SoundKind.NEW_ORDER -> ToneGenerator.TONE_PROP_PROMPT
            SoundKind.SUPPORT_ALERT -> ToneGenerator.TONE_PROP_NACK
        }
        val generator = ToneGenerator(AudioManager.STREAM_MUSIC, 80)
        toneGenerator = generator
        generator.startTone(tone, 650)
    }

    @Synchronized
    fun stop() {
        toneGenerator?.stopTone()
        toneGenerator?.release()
        toneGenerator = null
    }
}
