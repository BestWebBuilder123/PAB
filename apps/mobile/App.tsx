import React, {useState} from 'react';
import {StatusBar, StyleSheet, Text, TouchableOpacity, View, Linking} from 'react-native';
import WebView from 'react-native-webview';
import {VIDEO_EDITOR_URL} from './config';

export default function App() {
  const [failed, setFailed] = useState(false);
  const [message, setMessage] = useState('Check your connection and retry.');
  const [reloadKey, setReloadKey] = useState(0);

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor="#08090e" translucent={false} />
      {failed ? (
        <View style={styles.error}>
          <Text style={styles.mark}>P.</Text>
          <Text style={styles.title}>PAB Motion couldn't load</Text>
          <Text style={styles.copy}>{message}</Text>
          <TouchableOpacity style={styles.retry} onPress={() => {setFailed(false);setReloadKey(value => value + 1);}}>
            <Text style={styles.retryText}>Try again</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.browser} onPress={() => Linking.openURL(VIDEO_EDITOR_URL)}>
            <Text style={styles.browserText}>Open in browser</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <WebView
          key={reloadKey}
          source={{uri: VIDEO_EDITOR_URL}}
          javaScriptEnabled
          domStorageEnabled
          allowFileAccess
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          setSupportMultipleWindows={false}
          originWhitelist={['https://*']}
          onError={event => {setMessage(event.nativeEvent.description || 'The editor website could not be reached.');setFailed(true);}}
          onHttpError={event => {
            if (event.nativeEvent.statusCode >= 400) {
              setMessage(`The editor website returned HTTP ${event.nativeEvent.statusCode}.`);
              setFailed(true);
            }
          }}
          style={styles.webview}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root:{flex:1,backgroundColor:'#08090e'},
  webview:{flex:1,backgroundColor:'#08090e'},
  error:{flex:1,alignItems:'center',justifyContent:'center',padding:28,backgroundColor:'#08090e'},
  mark:{fontSize:36,fontWeight:'900',color:'#a18bff',marginBottom:12},
  title:{fontSize:18,fontWeight:'800',color:'#f4f5fb'},
  copy:{fontSize:12,lineHeight:19,color:'#9299ad',textAlign:'center',marginTop:9},
  retry:{marginTop:22,backgroundColor:'#8068eb',paddingHorizontal:24,paddingVertical:12,borderRadius:11},
  retryText:{fontSize:12,fontWeight:'800',color:'#fff'},
  browser:{padding:13,marginTop:5},
  browserText:{fontSize:11,fontWeight:'700',color:'#b7a7ff'}
});
