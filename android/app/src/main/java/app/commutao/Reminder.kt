package app.commutao

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.ZoneId
import org.json.JSONObject

private const val FIRE = "app.commutao.REMINDER"
private const val CONFIRM = "app.commutao.CONFIRM"
private const val DISMISS = "app.commutao.DISMISS"
private const val CHANNEL = "trips"
private const val NOTIFICATION = 1

/** Aviso diario para apuntar el viaje sin abrir la app. No arranca React Native. */
object Reminder {
    private fun prefs(context: Context) =
        context.getSharedPreferences("reminder", Context.MODE_PRIVATE)

    fun configure(context: Context, config: JSONObject) {
        prefs(context).edit().putString("config", config.toString()).apply()
        schedule(context)
    }

    private fun config(context: Context): JSONObject? =
        prefs(context).getString("config", null)?.let(::JSONObject)?.takeIf {
            it.optBoolean("enabled")
        }

    /** Próxima hora de aviso. `days` usa 1 = lunes … 7 = domingo. */
    fun next(now: LocalDateTime, time: LocalTime, days: Set<Int>): LocalDateTime? =
        (0L..7L)
            .map { now.toLocalDate().plusDays(it).atTime(time) }
            .firstOrNull { it.isAfter(now) && it.dayOfWeek.value in days }

    fun schedule(context: Context) {
        val alarms = context.getSystemService(AlarmManager::class.java)
        val intent = broadcast(context, Intent(context, ReminderReceiver::class.java).setAction(FIRE))
        alarms.cancel(intent)
        val config = config(context) ?: return
        val days = config.getJSONArray("days")
        val at =
            next(
                LocalDateTime.now(),
                LocalTime.of(config.getInt("hour"), config.getInt("minute")),
                (0 until days.length()).map(days::getInt).toSet(),
            ) ?: return
        // No hace falta exactitud, y así no se pide el permiso de alarmas exactas.
        alarms.setAndAllowWhileIdle(
            AlarmManager.RTC_WAKEUP,
            at.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli(),
            intent,
        )
    }

    fun show(context: Context) {
        val config = config(context) ?: return
        val date = LocalDate.now().toString()
        val confirm =
            Intent(context, ReminderReceiver::class.java)
                .setAction(CONFIRM)
                .putExtra("date", date)
                .putExtra("routeId", config.getString("routeId"))
        val dismiss = Intent(context, ReminderReceiver::class.java).setAction(DISMISS)
        val open = openApp(context)
        val notification =
            builder(context)
                .setContentTitle(context.getString(R.string.reminder_title))
                .setContentText(
                    context.getString(
                        R.string.reminder_text,
                        config.getString("routeName"),
                        config.getString("riderNames"),
                    )
                )
                .setContentIntent(open)
                .addAction(action(context, R.string.reminder_confirm, broadcast(context, confirm)))
                .addAction(action(context, R.string.reminder_other, open))
                .addAction(action(context, R.string.reminder_none, broadcast(context, dismiss)))
                .setAutoCancel(true)
                .build()
        notify(context, notification)
    }

    fun confirm(context: Context, date: String, routeId: String) {
        Store(context)
            .addToInbox(
                JSONObject()
                    // Mismo identificador si se pulsa dos veces: React Native no lo duplica.
                    .put("id", "aviso-$date-$routeId")
                    .put("date", date)
                    .put("routeId", routeId)
            )
        CommutaoModule.inboxChanged()
        notify(
            context,
            builder(context)
                .setContentTitle(context.getString(R.string.reminder_done))
                .setContentIntent(openApp(context))
                .setAutoCancel(true)
                .setTimeoutAfter(4000)
                .build(),
        )
    }

    fun cancel(context: Context) = manager(context).cancel(NOTIFICATION)

    private fun manager(context: Context) = context.getSystemService(NotificationManager::class.java)

    private fun notify(context: Context, notification: Notification) =
        manager(context).notify(NOTIFICATION, notification)

    private fun builder(context: Context): Notification.Builder {
        manager(context)
            .createNotificationChannel(
                NotificationChannel(
                    CHANNEL,
                    context.getString(R.string.channel),
                    NotificationManager.IMPORTANCE_DEFAULT,
                )
            )
        return Notification.Builder(context, CHANNEL).setSmallIcon(R.drawable.ic_car)
    }

    private fun action(context: Context, label: Int, intent: PendingIntent) =
        Notification.Action.Builder(null, context.getString(label), intent).build()

    private fun openApp(context: Context) =
        PendingIntent.getActivity(
            context,
            0,
            Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            PendingIntent.FLAG_IMMUTABLE,
        )

    private fun broadcast(context: Context, intent: Intent) =
        PendingIntent.getBroadcast(
            context,
            0,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
}

class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            FIRE -> {
                Reminder.show(context)
                Reminder.schedule(context)
            }
            CONFIRM ->
                Reminder.confirm(
                    context,
                    intent.getStringExtra("date") ?: return,
                    intent.getStringExtra("routeId") ?: return,
                )
            DISMISS -> Reminder.cancel(context)
            else -> Reminder.schedule(context)
        }
    }
}
