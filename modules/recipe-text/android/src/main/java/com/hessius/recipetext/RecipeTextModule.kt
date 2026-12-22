package com.hessius.recipetext

import android.content.ActivityNotFoundException
import android.content.Context
import android.net.Uri
import androidx.core.content.FileProvider
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.activityresult.AppContextActivityResultLauncher
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

/** Reads the text in a picture with ML Kit's bundled model. The picture stays on the phone. */
class RecipeTextModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private lateinit var camera: AppContextActivityResultLauncher<CameraRequest, Boolean>

  override fun definition() = ModuleDefinition {
    Name("RecipeText")

    RegisterActivityContracts {
      camera = registerForActivityResult(CameraContract()) { _, _ -> }
    }

    AsyncFunction("recognise") { uri: Uri, promise: Promise ->
      val image = try {
        InputImage.fromFilePath(context, uri)
      } catch (cause: Exception) {
        promise.reject(UnreadablePictureException(cause))
        return@AsyncFunction
      }

      val sideways = image.rotationDegrees % 180 != 0
      val width = (if (sideways) image.height else image.width).toDouble()
      val height = (if (sideways) image.width else image.height).toDouble()

      val recogniser = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
      recogniser.process(image)
        .addOnSuccessListener { result ->
          promise.resolve(
            result.textBlocks.flatMap { it.lines }.mapNotNull { line ->
              val box = line.boundingBox ?: return@mapNotNull null
              mapOf(
                "text" to line.text,
                "x" to box.left / width,
                "y" to box.top / height,
                "width" to box.width() / width,
                "height" to box.height() / height
              )
            }
          )
        }
        .addOnFailureListener { cause -> promise.reject(UnreadablePictureException(cause)) }
        .addOnCompleteListener { recogniser.close() }
    }

    /**
     * Android only. expo-image-picker opens the camera only once CAMERA is in the
     * manifest and granted, and declaring it there stops the BrewMind browser's
     * own camera from opening. Asking the camera app needs neither.
     */
    AsyncFunction("takePhoto") Coroutine { ->
      val folder = File(context.cacheDir, "recipe-photos").apply { mkdirs() }
      val file = File.createTempFile("photo", ".jpg", folder)
      val shared = FileProvider.getUriForFile(
        context, "${context.packageName}.RecipePhotoFileProvider", file
      )
      val taken = try {
        camera.launch(CameraRequest(shared.toString()))
      } catch (cause: ActivityNotFoundException) {
        file.delete()
        throw NoCameraAppException(cause)
      }
      if (taken && file.length() > 0) {
        return@Coroutine Uri.fromFile(file).toString()
      }
      file.delete()
      return@Coroutine null
    }
  }
}

internal class UnreadablePictureException(cause: Throwable?) :
  CodedException("The picture could not be read", cause)

internal class NoCameraAppException(cause: Throwable?) :
  CodedException("No camera app is installed", cause)
