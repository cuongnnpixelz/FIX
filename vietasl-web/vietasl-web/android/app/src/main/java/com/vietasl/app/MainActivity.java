package com.vietasl.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override public void onCreate(Bundle savedInstanceState) {
        registerPlugin(VietASLSpeech.class);
        super.onCreate(savedInstanceState);
    }
}
