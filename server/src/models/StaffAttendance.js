import mongoose from 'mongoose';
const s = new mongoose.Schema({
  tenantId:{type:mongoose.Schema.Types.ObjectId,ref:'Tenant',required:true,index:true},
  userId:{type:mongoose.Schema.Types.ObjectId,ref:'User',required:true,index:true},
  date:{type:String,required:true}, // IST YYYY-MM-DD
  checkIn:{type:Date,default:null}, checkOut:{type:Date,default:null},
  durationMinutes:{type:Number,default:0},
  method:{type:String,enum:['gate_pin','gate_qr','app','manual'],default:'gate_pin'},
  notes:{type:String,default:''},
},{timestamps:true});
s.index({tenantId:1,userId:1,date:1},{unique:true,name:'tenant_staff_date_unique'});
export default mongoose.model('StaffAttendance',s);
