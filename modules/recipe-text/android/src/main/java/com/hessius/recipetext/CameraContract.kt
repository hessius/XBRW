package com.hessius.recipetext

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.MediaStore
import expo.modules.kotlin.activityresult.AppContextActivityResultContract
import java.io.Serializable

internal data class CameraRequest(val outputUri: String) : Serializable

/** Hands the photo to the camera app, which needs no camera permission of ours. */
internal class CameraContract : AppContextActivityResultContract<CameraRequest, Boolean> {
  override fun createIntent(context: Context, input: CameraRequest): Intent =
    Intent(MediaStore.ACTION_IMAGE_CAPTURE)
      .putExtra(MediaStore.EXTRA_OUTPUT, Uri.parse(input.outputUri))
      .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)

  override fun parseResult(input: CameraRequest, resultCode: Int, intent: Intent?): Boolean =
    resultCode == Activity.RESULT_OK
}
