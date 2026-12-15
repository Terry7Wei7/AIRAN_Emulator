package com.oran.twin.digitaltwin;
import org.eclipse.paho.client.mqttv3.*;
import org.eclipse.paho.client.mqttv3.persist.MemoryPersistence;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import jakarta.annotation.PreDestroy;
import java.time.Instant;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.concurrent.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
@Component
public class TwinMqttClient implements MqttCallbackExtended {
 private static final Logger log=LoggerFactory.getLogger(TwinMqttClient.class);
 private final TwinTelemetry telemetry;private final TwinObservationRepository history;private final SimpMessagingTemplate push;
 @Value("${digital-twin.mqtt.enabled:false}") private boolean enabled;
 @Value("${digital-twin.mqtt.uri:tcp://140.96.104.130:1883}") private String uri;
 @Value("${digital-twin.mqtt.topic:gnb/pm/cell}") private String topic;
 @Value("${digital-twin.mqtt.username:}") private String username;
 @Value("${digital-twin.mqtt.password:}") private String password;
 @Value("${digital-twin.mqtt.stale-seconds:40}") private int staleSeconds;
 private final ScheduledExecutorService worker=Executors.newSingleThreadScheduledExecutor(r->{var t=new Thread(r,"twin-mqtt");t.setDaemon(true);return t;});
 private volatile MqttAsyncClient client;private volatile boolean connecting;
 public TwinMqttClient(TwinTelemetry telemetry,TwinObservationRepository history,SimpMessagingTemplate push){this.telemetry=telemetry;this.history=history;this.push=push;}
 public Object status(){var s=telemetry.snapshot();s.put("enabled",enabled);s.put("topic",topic);s.put("staleSeconds",Math.max(5,staleSeconds));return s;}
 @EventListener(ApplicationReadyEvent.class) public void start(){if(enabled)worker.scheduleWithFixedDelay(this::connect,0,10,TimeUnit.SECONDS);}
 private void connect(){
  if(connecting)return;
  if(client!=null&&client.isConnected()){if(!telemetry.snapshot().path("subscribed").asBoolean())subscribe();return;}
  connecting=true;
  try{
   if(client==null){client=new MqttAsyncClient(uri,"ran-twin-"+UUID.randomUUID(),new MemoryPersistence());client.setCallback(this);}
   var options=new MqttConnectOptions();options.setAutomaticReconnect(true);options.setCleanSession(true);options.setConnectionTimeout(5);options.setKeepAliveInterval(30);
   if(!username.isBlank())options.setUserName(username);if(!password.isBlank())options.setPassword(password.toCharArray());
   client.connect(options).waitForCompletion(6000);
  }catch(Exception e){telemetry.connection(false,false,"MQTT 連線失敗，將自動重試");log.warn("Digital Twin MQTT connection failed ({})",e.getClass().getSimpleName());}
  finally{connecting=false;}
 }
 @Override public void connectComplete(boolean reconnect,String serverURI){subscribe();}
 private void subscribe(){
  telemetry.connection(true,false,"");
  try{client.subscribe(topic,1,null,new IMqttActionListener(){public void onSuccess(IMqttToken token){telemetry.connection(true,true,"");publish();log.info("Digital Twin subscribed to {}",topic);}public void onFailure(IMqttToken token,Throwable error){telemetry.connection(true,false,"MQTT 訂閱失敗");publish();}});}
  catch(Exception e){telemetry.connection(true,false,"MQTT 訂閱失敗");}
 }
 @Override public void connectionLost(Throwable cause){telemetry.connection(false,false,"MQTT 已斷線，正在重連");publish();}
 @Override public void messageArrived(String receivedTopic,MqttMessage message){
  var received=Instant.now();byte[] bytes=message.getPayload();
  try{bytes=telemetry.accept(bytes,received,message.isRetained());if(bytes==null)return;}
  catch(Exception e){log.warn("Rejected Digital Twin MQTT payload ({})",e.getClass().getSimpleName());return;}
  publish();
  // Raw records remain independent from simulated PM and preserve timing/provenance for future calibration.
  try{var row=new TwinObservation();row.receivedAt=received;row.topic=receivedTopic;row.retained=message.isRetained();row.payloadJson=new String(bytes,StandardCharsets.UTF_8);history.save(row);}
  catch(Exception e){log.warn("Digital Twin raw history could not be saved ({})",e.getClass().getSimpleName());}
 }
 private void publish(){try{push.convertAndSend("/topic/digital-twin",status());}catch(Exception ignored){}}
 @Override public void deliveryComplete(IMqttDeliveryToken token){}
 @PreDestroy public void stop(){worker.shutdownNow();try{if(client!=null){client.disconnectForcibly(500,500);client.close();}}catch(Exception ignored){}}
}
