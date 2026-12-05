/**
 * Theme: Light, Dark, or Auto (light from sunrise to sunset, dark from sunset to sunrise).
 * Runs inline in <head> before the page paints, so there is no flash of the wrong theme.
 * Stored on the device only: localStorage "cf-theme" = "light" | "dark" | "auto" (default "auto"),
 * and "cf-geo" = { lat, lng, tz } from the phone's rough location when the user allows it.
 * Without a location it falls back to a city for the phone's time zone.
 * Exposes window.__cfTheme() to re-apply, window.__cfSun(lat, lng, date) and window.__cfCoords() for Settings.
 */
export const THEME_SCRIPT = `(function(){try{
var D=document.documentElement;
var TZ={"Europe/Madrid":[41.39,2.17,"Barcelona"],"Europe/London":[51.51,-0.13,"London"],"Europe/Paris":[48.86,2.35,"Paris"],"Europe/Lisbon":[38.72,-9.14,"Lisbon"],"Europe/Berlin":[52.52,13.4,"Berlin"],"Europe/Rome":[41.9,12.5,"Rome"],"America/Chicago":[32.78,-96.8,"Dallas"],"America/New_York":[32.78,-79.93,"Charleston"],"America/Denver":[39.74,-104.99,"Denver"],"America/Los_Angeles":[34.05,-118.24,"Los Angeles"],"America/Phoenix":[33.45,-112.07,"Phoenix"],"Asia/Seoul":[37.57,126.98,"Seoul"],"Asia/Tokyo":[35.68,139.69,"Tokyo"]};
function tz(){try{return Intl.DateTimeFormat().resolvedOptions().timeZone||""}catch(e){return ""}}
function coords(){var z=tz();try{var g=JSON.parse(localStorage.getItem("cf-geo")||"null");if(g&&g.tz===z&&typeof g.lat==="number")return{lat:g.lat,lng:g.lng,src:"location",name:null}}catch(e){}
var c=TZ[z];if(c)return{lat:c[0],lng:c[1],src:"zone",name:c[2]};return null}
function sun(lat,lng,date){var r=Math.PI/180,dm=864e5,J1970=2440588,J2000=2451545;
var d=date.valueOf()/dm-0.5+J1970-J2000,lw=-lng*r,phi=lat*r;
var n=Math.round(d-0.0009-lw/(2*Math.PI)),ds=0.0009+lw/(2*Math.PI)+n;
var M=r*(357.5291+0.98560028*ds),C=r*(1.9148*Math.sin(M)+0.02*Math.sin(2*M)+0.0003*Math.sin(3*M));
var L=M+C+r*102.9372+Math.PI,dec=Math.asin(Math.sin(L)*Math.sin(r*23.4397));
var noon=J2000+ds+0.0053*Math.sin(M)-0.0069*Math.sin(2*L);
var cw=(Math.sin(-0.833*r)-Math.sin(phi)*Math.sin(dec))/(Math.cos(phi)*Math.cos(dec));
if(cw<-1)return{always:"light"};if(cw>1)return{always:"dark"};
var w=Math.acos(cw),a=0.0009+(w+lw)/(2*Math.PI)+n,set=J2000+a+0.0053*Math.sin(M)-0.0069*Math.sin(2*L),rise=noon-(set-noon);
function t(j){return new Date((j+0.5-J1970)*dm)}return{rise:t(rise),set:t(set)}}
function isDark(){var m=localStorage.getItem("cf-theme")||"auto";if(m==="dark")return true;if(m==="light")return false;
var now=new Date(),c=coords();if(!c){var h=now.getHours();return h<7||h>=19}
var s=sun(c.lat,c.lng,now);if(s.always)return s.always==="dark";return now<s.rise||now>=s.set}
function apply(){var dk=isDark();D.setAttribute("data-theme",dk?"dark":"light");
var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute("content",dk?"#0e1726":"#F6F3EC")}
window.__cfSun=sun;window.__cfCoords=coords;window.__cfTheme=apply;apply();
setInterval(apply,60000);document.addEventListener("DOMContentLoaded",apply);document.addEventListener("visibilitychange",function(){if(!document.hidden)apply()});
}catch(e){}})();`;
