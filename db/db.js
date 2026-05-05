import mongoose from 'mongoose'
import 'dotenv/config';

const connectDB= async()=>{
 try {
  await mongoose.connect("mongodb+srv://anonymoustabi6:tayyab786@mood-tools.ytviiui.mongodb.net/mood-tools")
  console.log('MongoDb Connected Successfully')
 } catch (error) {
  console.log("Mongodb connection failed",error)
 }
}

export default connectDB;